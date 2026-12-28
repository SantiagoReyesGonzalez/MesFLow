import {
  AddHouseholdUserSchema,
  CreatePocketSchema,
  GoalsSettingSchema,
  UpdateHouseholdUserSchema,
  UpdatePocketSchema,
  type HouseholdUser,
  type SavingsPocket,
} from '@shared/types';
import { generateId } from '../crypto';
import { errorResponse, json, parseJsonBody } from '../http';
import { scheduleAutoBackup } from '../backup';

export async function handleCreatePocket(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const parsed = await parseJsonBody(request, CreatePocketSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;
  const id = generateId('pock');

  await env.DB.prepare(
    `INSERT INTO savings_pockets (id, name, target_amount_cop, initial_balance_cop, is_property_equity, notes, sort_order, is_archived)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
  )
    .bind(id, d.name, d.target_amount_cop, d.initial_balance_cop, d.is_property_equity, d.notes, d.sort_order)
    .run();

  const pocket = await env.DB.prepare(`SELECT * FROM savings_pockets WHERE id = ?`).bind(id).first<SavingsPocket>();
  scheduleAutoBackup(env, ctx);
  return json({ pocket }, 201);
}

export async function handleUpdatePocket(
  id: string,
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const existing = await env.DB.prepare(`SELECT * FROM savings_pockets WHERE id = ?`).bind(id).first<SavingsPocket>();
  if (!existing) return errorResponse('Bolsillo no encontrado.', 404);

  const parsed = await parseJsonBody(request, UpdatePocketSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;

  await env.DB.prepare(
    `UPDATE savings_pockets
     SET name = ?, target_amount_cop = ?, initial_balance_cop = ?, is_property_equity = ?, notes = ?, sort_order = ?, is_archived = ?
     WHERE id = ?`
  )
    .bind(
      d.name ?? existing.name,
      d.target_amount_cop ?? existing.target_amount_cop,
      d.initial_balance_cop ?? existing.initial_balance_cop,
      d.is_property_equity ?? existing.is_property_equity,
      d.notes ?? existing.notes,
      d.sort_order ?? existing.sort_order,
      d.is_archived ?? existing.is_archived,
      id
    )
    .run();

  const updated = await env.DB.prepare(`SELECT * FROM savings_pockets WHERE id = ?`).bind(id).first<SavingsPocket>();
  scheduleAutoBackup(env, ctx);
  return json({ pocket: updated });
}

export async function handleUpdateGoals(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const parsed = await parseJsonBody(request, GoalsSettingSchema);
  if (!parsed.ok) return parsed.response;

  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO app_settings (key, value_json, updated_at)
     VALUES ('goals', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  )
    .bind(JSON.stringify(parsed.data), now)
    .run();

  scheduleAutoBackup(env, ctx);
  return json({ goalsSetting: parsed.data });
}

export async function handleListHouseholdUsers(env: Env): Promise<Response> {
  const res = await env.DB.prepare(
    `SELECT id, email, display_name, role, is_active, created_at FROM allowed_users ORDER BY role ASC, created_at ASC`
  ).all<HouseholdUser>();
  return json({ users: res.results });
}

export async function handleAddHouseholdUser(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  currentUser: HouseholdUser
): Promise<Response> {
  if (currentUser.role !== 'admin') {
    return errorResponse('Solo el administrador del hogar puede agregar nuevos correos.', 403);
  }
  const parsed = await parseJsonBody(request, AddHouseholdUserSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;

  const dup = await env.DB.prepare(`SELECT id FROM allowed_users WHERE LOWER(email) = ?`).bind(d.email).first();
  if (dup) {
    return errorResponse('Ese correo ya está registrado en el hogar.', 409);
  }

  const id = generateId('usr');
  await env.DB.prepare(
    `INSERT INTO allowed_users (id, email, display_name, role, is_active) VALUES (?, ?, ?, ?, 1)`
  )
    .bind(id, d.email, d.display_name, d.role)
    .run();

  const created = await env.DB.prepare(
    `SELECT id, email, display_name, role, is_active, created_at FROM allowed_users WHERE id = ?`
  )
    .bind(id)
    .first<HouseholdUser>();

  scheduleAutoBackup(env, ctx);
  return json({ user: created }, 201);
}

export async function handleUpdateHouseholdUser(
  id: string,
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  currentUser: HouseholdUser
): Promise<Response> {
  if (currentUser.role !== 'admin') {
    return errorResponse('Solo el administrador del hogar puede editar miembros.', 403);
  }
  const existing = await env.DB.prepare(
    `SELECT id, email, display_name, role, is_active, created_at FROM allowed_users WHERE id = ?`
  )
    .bind(id)
    .first<HouseholdUser>();
  if (!existing) return errorResponse('Usuario no encontrado.', 404);

  const parsed = await parseJsonBody(request, UpdateHouseholdUserSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;

  const nextRole = d.role ?? existing.role;
  const nextActive = d.is_active ?? existing.is_active;

  // Prevent locking out the last active admin
  if (existing.role === 'admin' && existing.is_active === 1 && (nextRole !== 'admin' || nextActive !== 1)) {
    const admins = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM allowed_users WHERE role = 'admin' AND is_active = 1`
    ).first<{ cnt: number }>();
    if ((admins?.cnt ?? 0) <= 1) {
      return errorResponse('No puedes desactivar al último administrador del hogar.', 400);
    }
  }

  await env.DB.prepare(
    `UPDATE allowed_users SET display_name = ?, role = ?, is_active = ? WHERE id = ?`
  )
    .bind(d.display_name ?? existing.display_name, nextRole, nextActive, id)
    .run();

  const updated = await env.DB.prepare(
    `SELECT id, email, display_name, role, is_active, created_at FROM allowed_users WHERE id = ?`
  )
    .bind(id)
    .first<HouseholdUser>();

  scheduleAutoBackup(env, ctx);
  return json({ user: updated });
}
