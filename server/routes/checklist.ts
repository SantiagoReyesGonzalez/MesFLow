import { DEFAULT_GOALS } from '@shared/finance';
import {
  CreateTemplateSchema,
  PayChecklistSchema,
  UpdateTemplateSchema,
  type ChecklistItem,
  type GoalsSetting,
  type HouseholdUser,
  type RecurringTemplate,
} from '@shared/types';
import { generateId } from '../crypto';
import { errorResponse, json, parseJsonBody } from '../http';
import { scheduleAutoBackup } from '../backup';
import { syncCategoryBudgetFromSubcategories } from './categories';

async function resolvePlanStartYm(env: Env, provided?: string): Promise<string> {
  if (provided) return provided;
  const row = await env.DB.prepare(`SELECT value_json FROM app_settings WHERE key = 'goals' LIMIT 1`).first<{
    value_json: string;
  }>();
  if (!row) return DEFAULT_GOALS.plan_start_ym;
  try {
    const parsed = JSON.parse(row.value_json) as Partial<GoalsSetting>;
    return parsed.plan_start_ym || DEFAULT_GOALS.plan_start_ym;
  } catch {
    return DEFAULT_GOALS.plan_start_ym;
  }
}

export async function ensureChecklistForPeriod(
  env: Env,
  periodYm: string,
  planStartYm?: string
): Promise<void> {
  const startYm = await resolvePlanStartYm(env, planStartYm);
  if (periodYm < startYm) return;

  const templates = await env.DB.prepare(
    `SELECT id, default_amount_cop FROM recurring_templates WHERE is_active = 1`
  ).all<{ id: string; default_amount_cop: number }>();

  if (templates.results.length === 0) return;

  const stmts = templates.results.map((t) =>
    env.DB.prepare(
      `INSERT OR IGNORE INTO monthly_checklist (id, period_ym, template_id, expected_amount_cop, status)
       VALUES (?, ?, ?, ?, 'pending')`
    ).bind(`ck_${periodYm}_${t.id}`, periodYm, t.id, t.default_amount_cop)
  );
  await env.DB.batch(stmts);
}

export async function handleGetChecklist(periodYm: string, env: Env): Promise<Response> {
  await ensureChecklistForPeriod(env, periodYm);
  const res = await env.DB.prepare(
    `SELECT mc.id, mc.period_ym, mc.template_id, mc.expected_amount_cop, mc.status, mc.transaction_id, mc.updated_at,
            rt.title, rt.category_id, rt.subcategory_id, rt.due_day, rt.default_paid_by,
            tx.amount_cop AS paid_amount_cop, tx.tx_date AS paid_date, tx.registered_by_name AS paid_by_name
     FROM monthly_checklist mc
     INNER JOIN recurring_templates rt ON rt.id = mc.template_id
     LEFT JOIN transactions tx ON tx.id = mc.transaction_id
     WHERE mc.period_ym = ?
     ORDER BY mc.status = 'paid', mc.status = 'skipped', rt.due_day ASC, rt.sort_order ASC`
  )
    .bind(periodYm)
    .all<ChecklistItem>();

  return json({ checklist: res.results });
}

export async function handlePayChecklistItem(
  itemId: string,
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  user: HouseholdUser
): Promise<Response> {
  const item = await env.DB.prepare(
    `SELECT mc.id, mc.period_ym, mc.template_id, mc.status, mc.transaction_id,
            rt.title, rt.category_id, rt.subcategory_id
     FROM monthly_checklist mc
     INNER JOIN recurring_templates rt ON rt.id = mc.template_id
     WHERE mc.id = ? LIMIT 1`
  )
    .bind(itemId)
    .first<{
      id: string;
      period_ym: string;
      template_id: string;
      status: string;
      transaction_id: string | null;
      title: string;
      category_id: string;
      subcategory_id: string | null;
    }>();

  if (!item) return errorResponse('Gasto base mensual no encontrado.', 404);
  if (item.status === 'paid' && item.transaction_id) {
    return errorResponse('Este gasto base ya fue marcado como pagado.', 409);
  }

  const parsed = await parseJsonBody(request, PayChecklistSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;
  const txId = generateId('tx');
  const now = new Date().toISOString();
  const description = d.description?.trim() ? d.description.trim() : item.title;

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO transactions (
         id, period_ym, tx_date, kind, category_id, subcategory_id, pocket_id, pocket_direction,
         amount_cop, description, payment_method, registered_by_user_id, registered_by_name, created_at, updated_at
       ) VALUES (?, ?, ?, 'base_expense', ?, ?, NULL, 1, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      txId,
      item.period_ym,
      d.tx_date,
      item.category_id,
      item.subcategory_id ?? null,
      d.amount_cop,
      description,
      d.payment_method ?? 'Banco',
      user.id,
      user.display_name,
      now,
      now
    ),
    env.DB.prepare(
      `UPDATE monthly_checklist SET status = 'paid', transaction_id = ?, updated_at = ? WHERE id = ?`
    ).bind(txId, now, item.id),
  ]);

  scheduleAutoBackup(env, ctx);
  return json({ ok: true, transaction_id: txId });
}

export async function handleReopenChecklistItem(
  itemId: string,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const item = await env.DB.prepare(
    `SELECT id, transaction_id FROM monthly_checklist WHERE id = ? LIMIT 1`
  )
    .bind(itemId)
    .first<{ id: string; transaction_id: string | null }>();

  if (!item) return errorResponse('Gasto base mensual no encontrado.', 404);
  const now = new Date().toISOString();

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE monthly_checklist SET status = 'pending', transaction_id = NULL, updated_at = ? WHERE id = ?`
    ).bind(now, itemId),
  ];
  if (item.transaction_id) {
    stmts.push(env.DB.prepare(`DELETE FROM transactions WHERE id = ?`).bind(item.transaction_id));
  }
  await env.DB.batch(stmts);
  scheduleAutoBackup(env, ctx);
  return json({ ok: true });
}

export async function handleSkipChecklistItem(
  itemId: string,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const item = await env.DB.prepare(
    `SELECT id, status, transaction_id FROM monthly_checklist WHERE id = ? LIMIT 1`
  )
    .bind(itemId)
    .first<{ id: string; status: string; transaction_id: string | null }>();
  if (!item) return errorResponse('Gasto base mensual no encontrado.', 404);

  const now = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE monthly_checklist SET status = 'skipped', transaction_id = NULL, updated_at = ? WHERE id = ?`
    ).bind(now, itemId),
  ];
  if (item.transaction_id) {
    stmts.push(env.DB.prepare(`DELETE FROM transactions WHERE id = ?`).bind(item.transaction_id));
  }
  await env.DB.batch(stmts);
  scheduleAutoBackup(env, ctx);
  return json({ ok: true });
}

export async function handleCreateTemplate(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const parsed = await parseJsonBody(request, CreateTemplateSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;
  const id = generateId('tpl');

  const tplStmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO recurring_templates (id, category_id, subcategory_id, title, default_amount_cop, due_day, default_paid_by, is_active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, d.category_id, d.subcategory_id ?? null, d.title, d.default_amount_cop, d.due_day, d.default_paid_by, d.is_active, d.sort_order),
  ];

  // Keep linked subcategory budget in sync if creating a recurring bill with an amount
  if (d.subcategory_id && d.default_amount_cop > 0) {
    tplStmts.push(
      env.DB.prepare(`UPDATE subcategories SET monthly_budget_cop = ? WHERE id = ?`).bind(
        d.default_amount_cop,
        d.subcategory_id
      )
    );
  }

  await env.DB.batch(tplStmts);
  if (d.subcategory_id && d.default_amount_cop > 0) {
    await syncCategoryBudgetFromSubcategories(env, d.category_id, false);
  }

  const tpl = await env.DB.prepare(`SELECT * FROM recurring_templates WHERE id = ?`).bind(id).first<RecurringTemplate>();
  scheduleAutoBackup(env, ctx);
  return json({ template: tpl }, 201);
}

export async function handleUpdateTemplate(
  id: string,
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const existing = await env.DB.prepare(`SELECT * FROM recurring_templates WHERE id = ?`).bind(id).first<RecurringTemplate>();
  if (!existing) return errorResponse('Plantilla fija no encontrada.', 404);

  const parsed = await parseJsonBody(request, UpdateTemplateSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;

  const newAmount = d.default_amount_cop ?? existing.default_amount_cop;
  const nextCatId = d.category_id ?? existing.category_id;
  const nextSubId = d.subcategory_id !== undefined ? d.subcategory_id : existing.subcategory_id;

  const updateStmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE recurring_templates
       SET category_id = ?, subcategory_id = ?, title = ?, default_amount_cop = ?,
           due_day = ?, default_paid_by = ?, is_active = ?, sort_order = ?
       WHERE id = ?`
    ).bind(
      nextCatId,
      nextSubId,
      d.title ?? existing.title,
      newAmount,
      d.due_day ?? existing.due_day,
      d.default_paid_by ?? existing.default_paid_by,
      d.is_active ?? existing.is_active,
      d.sort_order ?? existing.sort_order,
      id
    ),
    // Keep pending checklist expected amounts synced with updated template value
    env.DB.prepare(
      `UPDATE monthly_checklist SET expected_amount_cop = ? WHERE template_id = ? AND status = 'pending'`
    ).bind(newAmount, id),
  ];

  // Bidirectional sync: keep the linked subcategory's monthly budget matching the fixed bill amount
  if (nextSubId && newAmount > 0) {
    updateStmts.push(
      env.DB.prepare(`UPDATE subcategories SET monthly_budget_cop = ? WHERE id = ?`).bind(newAmount, nextSubId)
    );
  }

  await env.DB.batch(updateStmts);

  if (nextSubId && newAmount > 0) {
    await syncCategoryBudgetFromSubcategories(env, nextCatId, false);
    if (existing.category_id !== nextCatId) {
      await syncCategoryBudgetFromSubcategories(env, existing.category_id, false);
    }
  }

  const updated = await env.DB.prepare(`SELECT * FROM recurring_templates WHERE id = ?`).bind(id).first<RecurringTemplate>();
  scheduleAutoBackup(env, ctx);
  return json({ template: updated });
}

export async function handleDeleteTemplate(
  id: string,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const existing = await env.DB.prepare(`SELECT id FROM recurring_templates WHERE id = ?`).bind(id).first();
  if (!existing) return errorResponse('Plantilla fija no encontrada.', 404);

  await env.DB.prepare(`UPDATE recurring_templates SET is_active = 0 WHERE id = ?`).bind(id).run();
  await env.DB.prepare(`DELETE FROM monthly_checklist WHERE template_id = ? AND status = 'pending'`).bind(id).run();
  scheduleAutoBackup(env, ctx);
  return json({ ok: true });
}
