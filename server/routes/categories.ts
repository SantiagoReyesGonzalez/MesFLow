import { findSpellingDuplicates } from '@shared/fuzzy';
import {
  CreateCategorySchema,
  CreateSubcategorySchema,
  UpdateCategorySchema,
  UpdateSubcategorySchema,
  type Category,
  type Subcategory,
} from '@shared/types';
import { generateId } from '../crypto';
import { errorResponse, json, parseJsonBody } from '../http';
import { scheduleAutoBackup } from '../backup';

/**
 * Keeps parent category monthly_budget_cop in sync with the sum of its active budgeted subcategories.
 */
export async function syncCategoryBudgetFromSubcategories(
  env: Env,
  categoryId: string,
  allowClearToNull = false
): Promise<number | null | undefined> {
  const row = await env.DB.prepare(
    `SELECT COALESCE(SUM(monthly_budget_cop), 0) AS total, COUNT(*) AS cnt
     FROM subcategories
     WHERE category_id = ? AND is_archived = 0 AND monthly_budget_cop IS NOT NULL AND monthly_budget_cop > 0`
  )
    .bind(categoryId)
    .first<{ total: number; cnt: number }>();

  if (row && row.cnt > 0) {
    await env.DB.prepare(`UPDATE categories SET monthly_budget_cop = ? WHERE id = ?`)
      .bind(row.total, categoryId)
      .run();
    return row.total;
  }

  if (allowClearToNull) {
    await env.DB.prepare(`UPDATE categories SET monthly_budget_cop = NULL WHERE id = ?`)
      .bind(categoryId)
      .run();
    return null;
  }

  return undefined;
}

export async function handleCreateCategory(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const parsed = await parseJsonBody(request, CreateCategorySchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;

  // Spelling & phonetic duplicate validation against active categories of the same kind
  const existingCats = await env.DB.prepare(
    `SELECT id, name FROM categories WHERE kind = ? AND is_archived = 0`
  )
    .bind(d.kind)
    .all<{ id: string; name: string }>();

  const dupCheck = findSpellingDuplicates(d.name, existingCats.results, (c) => c.name);
  if (dupCheck.strict) {
    return json(
      {
        error: `Ya existe una categoría casi igual: "${dupCheck.strict.name}". Evitamos duplicados por ortografía.`,
        duplicate: dupCheck.strict,
      },
      409
    );
  }
  if (!d.force && dupCheck.similar.length > 0) {
    return json(
      {
        error: `Existe una categoría muy parecida: "${dupCheck.similar[0].name}". Confirma si realmente quieres crear otra.`,
        duplicate: dupCheck.similar[0],
        canForce: true,
      },
      409
    );
  }

  const id = generateId('cat');

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO categories (id, name, kind, icon, color, monthly_budget_cop, sort_order, is_archived)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
    ).bind(id, d.name, d.kind, d.icon, d.color, d.monthly_budget_cop ?? null, d.sort_order),
  ];

  // If this is a base_expense and the user opted in (default in UI), also add it to recurring_templates
  // so it appears immediately in "Gastos Base" every month
  if (d.kind === 'base_expense' && d.add_to_checklist) {
    const tplId = generateId('tpl');
    stmts.push(
      env.DB.prepare(
        `INSERT INTO recurring_templates (id, category_id, subcategory_id, title, default_amount_cop, due_day, default_paid_by, is_active, sort_order)
         VALUES (?, ?, NULL, ?, ?, ?, 'Hogar', 1, 200)`
      ).bind(tplId, id, d.name, d.monthly_budget_cop ?? 0, d.due_day ?? 10)
    );
  }

  await env.DB.batch(stmts);

  const cat = await env.DB.prepare(`SELECT * FROM categories WHERE id = ?`).bind(id).first<Category>();
  scheduleAutoBackup(env, ctx);
  return json({ category: cat }, 201);
}

export async function handleUpdateCategory(
  id: string,
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const existing = await env.DB.prepare(`SELECT * FROM categories WHERE id = ?`).bind(id).first<Category>();
  if (!existing) return errorResponse('Categoría no encontrada.', 404);

  const parsed = await parseJsonBody(request, UpdateCategorySchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;

  await env.DB.prepare(
    `UPDATE categories
     SET name = ?, kind = ?, icon = ?, color = ?, monthly_budget_cop = ?, sort_order = ?, is_archived = ?
     WHERE id = ?`
  )
    .bind(
      d.name ?? existing.name,
      d.kind ?? existing.kind,
      d.icon ?? existing.icon,
      d.color ?? existing.color,
      d.monthly_budget_cop !== undefined ? d.monthly_budget_cop : existing.monthly_budget_cop,
      d.sort_order ?? existing.sort_order,
      d.is_archived ?? existing.is_archived,
      id
    )
    .run();

  const updated = await env.DB.prepare(`SELECT * FROM categories WHERE id = ?`).bind(id).first<Category>();
  scheduleAutoBackup(env, ctx);
  return json({ category: updated });
}

export async function handleCreateSubcategory(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const parsed = await parseJsonBody(request, CreateSubcategorySchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;

  const cat = await env.DB.prepare(`SELECT id FROM categories WHERE id = ?`).bind(d.category_id).first();
  if (!cat) return errorResponse('La categoría padre no existe.', 404);

  // Spelling & phonetic duplicate validation against active subcategories in this category
  const existingSubs = await env.DB.prepare(
    `SELECT id, name FROM subcategories WHERE category_id = ? AND is_archived = 0`
  )
    .bind(d.category_id)
    .all<{ id: string; name: string }>();

  const dupCheck = findSpellingDuplicates(d.name, existingSubs.results, (s) => s.name);
  if (dupCheck.strict) {
    return json(
      {
        error: `Ya existe una subcategoría casi igual: "${dupCheck.strict.name}". Evitamos duplicados por ortografía.`,
        duplicate: dupCheck.strict,
      },
      409
    );
  }
  if (!d.force && dupCheck.similar.length > 0) {
    return json(
      {
        error: `Existe una subcategoría muy parecida: "${dupCheck.similar[0].name}". Confirma si realmente quieres crear otra.`,
        duplicate: dupCheck.similar[0],
        canForce: true,
      },
      409
    );
  }

  const id = generateId('sub');
  await env.DB.prepare(
    `INSERT INTO subcategories (id, category_id, name, monthly_budget_cop, sort_order, is_archived)
     VALUES (?, ?, ?, ?, ?, 0)`
  )
    .bind(id, d.category_id, d.name, d.monthly_budget_cop ?? null, d.sort_order)
    .run();

  const categoryBudgetCop = await syncCategoryBudgetFromSubcategories(env, d.category_id, false);
  const sub = await env.DB.prepare(`SELECT * FROM subcategories WHERE id = ?`).bind(id).first<Subcategory>();
  scheduleAutoBackup(env, ctx);
  return json({ subcategory: sub, category_budget_cop: categoryBudgetCop }, 201);
}

export async function handleUpdateSubcategory(
  id: string,
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const existing = await env.DB.prepare(`SELECT * FROM subcategories WHERE id = ?`).bind(id).first<Subcategory>();
  if (!existing) return errorResponse('Subcategoría no encontrada.', 404);

  const parsed = await parseJsonBody(request, UpdateSubcategorySchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;

  const nextBudget = d.monthly_budget_cop !== undefined ? d.monthly_budget_cop : existing.monthly_budget_cop;
  const nextArchived = d.is_archived ?? existing.is_archived;

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE subcategories SET name = ?, monthly_budget_cop = ?, sort_order = ?, is_archived = ? WHERE id = ?`
    ).bind(d.name ?? existing.name, nextBudget, d.sort_order ?? existing.sort_order, nextArchived, id),
  ];

  // Bidirectional sync with any recurring fixed bill linked to this subcategory
  if (nextArchived === 1) {
    stmts.push(
      env.DB.prepare(`UPDATE recurring_templates SET is_active = 0 WHERE subcategory_id = ?`).bind(id),
      env.DB.prepare(
        `DELETE FROM monthly_checklist
         WHERE status = 'pending'
           AND template_id IN (SELECT id FROM recurring_templates WHERE subcategory_id = ?)`
      ).bind(id)
    );
  } else if (d.monthly_budget_cop !== undefined && d.monthly_budget_cop !== null && d.monthly_budget_cop > 0) {
    stmts.push(
      env.DB.prepare(
        `UPDATE recurring_templates SET default_amount_cop = ? WHERE subcategory_id = ? AND is_active = 1`
      ).bind(d.monthly_budget_cop, id),
      env.DB.prepare(
        `UPDATE monthly_checklist
         SET expected_amount_cop = ?
         WHERE status = 'pending'
           AND template_id IN (SELECT id FROM recurring_templates WHERE subcategory_id = ? AND is_active = 1)`
      ).bind(d.monthly_budget_cop, id)
    );
  }

  await env.DB.batch(stmts);

  const hadBudget = existing.monthly_budget_cop !== null && existing.monthly_budget_cop > 0;
  const categoryBudgetCop = await syncCategoryBudgetFromSubcategories(env, existing.category_id, hadBudget);
  const updated = await env.DB.prepare(`SELECT * FROM subcategories WHERE id = ?`).bind(id).first<Subcategory>();
  scheduleAutoBackup(env, ctx);
  return json({ subcategory: updated, category_budget_cop: categoryBudgetCop });
}
