import {
  CreateTransactionSchema,
  UpdateTransactionSchema,
  type HouseholdUser,
  type TransactionRecord,
} from '@shared/types';
import { generateId } from '../crypto';
import { errorResponse, json, parseJsonBody } from '../http';
import { scheduleAutoBackup } from '../backup';

export async function handleListTransactions(url: URL, env: Env): Promise<Response> {
  const period = url.searchParams.get('period');
  const kind = url.searchParams.get('kind');
  const categoryId = url.searchParams.get('category_id');
  const registeredBy = url.searchParams.get('registered_by');
  const q = url.searchParams.get('q')?.trim();

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (period) {
    clauses.push('period_ym = ?');
    params.push(period);
  }
  if (kind) {
    clauses.push('kind = ?');
    params.push(kind);
  }
  if (categoryId) {
    clauses.push('category_id = ?');
    params.push(categoryId);
  }
  if (registeredBy) {
    clauses.push('registered_by_name = ?');
    params.push(registeredBy);
  }
  if (q) {
    clauses.push('LOWER(description) LIKE ?');
    params.push(`%${q.toLowerCase()}%`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const stmt = env.DB.prepare(
    `SELECT * FROM transactions ${whereSql} ORDER BY tx_date DESC, created_at DESC LIMIT 500`
  ).bind(...params);

  const res = await stmt.all<TransactionRecord>();
  return json({ transactions: res.results });
}

export async function handleCreateTransaction(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  user: HouseholdUser
): Promise<Response> {
  const parsed = await parseJsonBody(request, CreateTransactionSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;
  const periodYm = d.tx_date.slice(0, 7);
  const id = generateId('tx');
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO transactions (
       id, period_ym, tx_date, kind, category_id, subcategory_id, pocket_id, pocket_direction,
       amount_cop, description, payment_method, registered_by_user_id, registered_by_name, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      periodYm,
      d.tx_date,
      d.kind,
      d.category_id,
      d.subcategory_id ?? null,
      d.kind === 'savings' ? (d.pocket_id ?? null) : null,
      d.kind === 'savings' ? d.pocket_direction : 1,
      d.amount_cop,
      d.description ?? '',
      d.payment_method ?? null,
      user.id,
      user.display_name,
      now,
      now
    )
    .run();

  const created = await env.DB.prepare(`SELECT * FROM transactions WHERE id = ?`).bind(id).first<TransactionRecord>();
  scheduleAutoBackup(env, ctx);
  return json({ transaction: created }, 201);
}

export async function handleUpdateTransaction(
  id: string,
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const existing = await env.DB.prepare(`SELECT * FROM transactions WHERE id = ?`).bind(id).first<TransactionRecord>();
  if (!existing) return errorResponse('Movimiento no encontrado.', 404);

  const parsed = await parseJsonBody(request, UpdateTransactionSchema);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data;

  const txDate = d.tx_date ?? existing.tx_date;
  const periodYm = txDate.slice(0, 7);
  const kind = d.kind ?? existing.kind;
  const categoryId = d.category_id ?? existing.category_id;
  const subcategoryId = d.subcategory_id !== undefined ? d.subcategory_id : existing.subcategory_id;
  const pocketId = kind === 'savings' ? (d.pocket_id !== undefined ? d.pocket_id : existing.pocket_id) : null;
  const pocketDir = kind === 'savings' ? (d.pocket_direction ?? existing.pocket_direction) : 1;
  const amountCop = d.amount_cop ?? existing.amount_cop;
  const description = d.description !== undefined ? d.description : existing.description;
  const paymentMethod = d.payment_method !== undefined ? d.payment_method : existing.payment_method;
  const now = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE transactions
     SET period_ym = ?, tx_date = ?, kind = ?, category_id = ?, subcategory_id = ?,
         pocket_id = ?, pocket_direction = ?, amount_cop = ?, description = ?,
         payment_method = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      periodYm,
      txDate,
      kind,
      categoryId,
      subcategoryId,
      pocketId,
      pocketDir,
      amountCop,
      description,
      paymentMethod,
      now,
      id
    )
    .run();

  const updated = await env.DB.prepare(`SELECT * FROM transactions WHERE id = ?`).bind(id).first<TransactionRecord>();
  scheduleAutoBackup(env, ctx);
  return json({ transaction: updated });
}

export async function handleDeleteTransaction(
  id: string,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const existing = await env.DB.prepare(`SELECT id FROM transactions WHERE id = ?`).bind(id).first();
  if (!existing) return errorResponse('Movimiento no encontrado.', 404);

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE monthly_checklist SET status = 'pending', transaction_id = NULL, updated_at = ? WHERE transaction_id = ?`
    ).bind(now, id),
    env.DB.prepare(`DELETE FROM transactions WHERE id = ?`).bind(id),
  ]);

  scheduleAutoBackup(env, ctx);
  return json({ ok: true });
}
