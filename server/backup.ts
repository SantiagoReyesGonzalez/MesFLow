import { generateMovementsCsv } from '@shared/finance';
import {
  BackupPayloadSchema,
  type BackupPayload,
  type Category,
  type HouseholdUser,
  type SavingsPocket,
  type Subcategory,
  type TransactionRecord,
} from '@shared/types';
import { decryptSecret } from './crypto';
import { getSecrets, logError, logInfo } from './env';
import { errorResponse, json, parseJsonBody } from './http';

const DRIVE_FOLDER_NAME = 'MesFlow - Respaldos';
const MIN_AUTO_SYNC_INTERVAL_MS = 60_000;

export async function buildBackupPayload(env: Env): Promise<BackupPayload> {
  const [users, categories, subcategories, templates, pockets, transactions, checklist, settings] =
    await Promise.all([
      env.DB.prepare(`SELECT id, email, display_name, role, is_active, created_at FROM allowed_users ORDER BY created_at`).all(),
      env.DB.prepare(`SELECT id, name, kind, icon, color, monthly_budget_cop, sort_order, is_archived, created_at FROM categories ORDER BY sort_order, name`).all(),
      env.DB.prepare(`SELECT id, category_id, name, monthly_budget_cop, sort_order, is_archived, created_at FROM subcategories ORDER BY category_id, sort_order, name`).all(),
      env.DB.prepare(`SELECT id, category_id, subcategory_id, title, default_amount_cop, due_day, default_paid_by, is_active, sort_order, created_at FROM recurring_templates ORDER BY sort_order, title`).all(),
      env.DB.prepare(`SELECT id, name, target_amount_cop, initial_balance_cop, is_property_equity, notes, sort_order, is_archived, created_at FROM savings_pockets ORDER BY sort_order, name`).all(),
      env.DB.prepare(`SELECT id, period_ym, tx_date, kind, category_id, subcategory_id, pocket_id, pocket_direction, amount_cop, description, payment_method, registered_by_user_id, registered_by_name, created_at, updated_at FROM transactions ORDER BY tx_date DESC, created_at DESC`).all(),
      env.DB.prepare(`SELECT id, period_ym, template_id, expected_amount_cop, status, transaction_id, updated_at FROM monthly_checklist ORDER BY period_ym DESC, id`).all(),
      env.DB.prepare(`SELECT key, value_json, updated_at FROM app_settings ORDER BY key`).all(),
    ]);

  return {
    schema_version: 1,
    app: 'MesFlow',
    exported_at: new Date().toISOString(),
    allowed_users: users.results as BackupPayload['allowed_users'],
    categories: categories.results as BackupPayload['categories'],
    subcategories: subcategories.results as BackupPayload['subcategories'],
    recurring_templates: templates.results as BackupPayload['recurring_templates'],
    savings_pockets: pockets.results as BackupPayload['savings_pockets'],
    transactions: transactions.results as BackupPayload['transactions'],
    monthly_checklist: checklist.results as BackupPayload['monthly_checklist'],
    app_settings: settings.results as BackupPayload['app_settings'],
  };
}

export async function buildMovementsCsv(env: Env): Promise<string> {
  const [cats, subs, pocks, txs] = await Promise.all([
    env.DB.prepare(`SELECT id, name FROM categories`).all<Pick<Category, 'id' | 'name'>>(),
    env.DB.prepare(`SELECT id, name FROM subcategories`).all<Pick<Subcategory, 'id' | 'name'>>(),
    env.DB.prepare(`SELECT id, name FROM savings_pockets`).all<Pick<SavingsPocket, 'id' | 'name'>>(),
    env.DB.prepare(`SELECT * FROM transactions ORDER BY tx_date DESC, created_at DESC`).all<TransactionRecord>(),
  ]);

  return generateMovementsCsv(
    txs.results,
    new Map(cats.results.map((c) => [c.id, c.name])),
    new Map(subs.results.map((s) => [s.id, s.name])),
    new Map(pocks.results.map((p) => [p.id, p.name]))
  );
}

export async function handleExportCsv(env: Env): Promise<Response> {
  const csv = await buildMovementsCsv(env);
  const dateTag = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="mesflow_movimientos_${dateTag}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function handleExportJson(env: Env): Promise<Response> {
  const payload = await buildBackupPayload(env);
  const dateTag = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="mesflow_respaldo_${dateTag}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function handleRestoreBackup(
  request: Request,
  env: Env,
  user: HouseholdUser
): Promise<Response> {
  if (user.role !== 'admin') {
    return errorResponse('Solo el administrador del hogar puede restaurar respaldos completos.', 403);
  }

  const parsed = await parseJsonBody(request, BackupPayloadSchema);
  if (!parsed.ok) return parsed.response;
  const p = parsed.data;

  const stmts: D1PreparedStatement[] = [];

  // Preserve current admin session safety by keeping allowed_users intact if backup omits them
  stmts.push(env.DB.prepare(`DELETE FROM monthly_checklist`));
  stmts.push(env.DB.prepare(`DELETE FROM transactions`));
  stmts.push(env.DB.prepare(`DELETE FROM recurring_templates`));
  stmts.push(env.DB.prepare(`DELETE FROM subcategories`));
  stmts.push(env.DB.prepare(`DELETE FROM categories`));
  stmts.push(env.DB.prepare(`DELETE FROM savings_pockets`));
  stmts.push(env.DB.prepare(`DELETE FROM app_settings`));

  for (const u of p.allowed_users) {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO allowed_users (id, email, display_name, role, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(u.id, u.email.toLowerCase(), u.display_name, u.role, u.is_active, u.created_at)
    );
  }

  // Ensure the restoring admin always stays active
  stmts.push(
    env.DB.prepare(`UPDATE allowed_users SET is_active = 1, role = 'admin' WHERE id = ?`).bind(user.id)
  );

  for (const c of p.categories) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO categories (id, name, kind, icon, color, monthly_budget_cop, sort_order, is_archived, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(c.id, c.name, c.kind, c.icon, c.color, c.monthly_budget_cop, c.sort_order, c.is_archived, c.created_at)
    );
  }

  for (const s of p.subcategories) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO subcategories (id, category_id, name, monthly_budget_cop, sort_order, is_archived, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(s.id, s.category_id, s.name, s.monthly_budget_cop, s.sort_order, s.is_archived, s.created_at)
    );
  }

  for (const t of p.recurring_templates) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO recurring_templates (id, category_id, subcategory_id, title, default_amount_cop, due_day, default_paid_by, is_active, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(t.id, t.category_id, t.subcategory_id, t.title, t.default_amount_cop, t.due_day, t.default_paid_by, t.is_active, t.sort_order, t.created_at)
    );
  }

  for (const pk of p.savings_pockets) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO savings_pockets (id, name, target_amount_cop, initial_balance_cop, is_property_equity, notes, sort_order, is_archived, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(pk.id, pk.name, pk.target_amount_cop, pk.initial_balance_cop, pk.is_property_equity, pk.notes, pk.sort_order, pk.is_archived, pk.created_at)
    );
  }

  for (const tx of p.transactions) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO transactions (id, period_ym, tx_date, kind, category_id, subcategory_id, pocket_id, pocket_direction, amount_cop, description, payment_method, registered_by_user_id, registered_by_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        tx.id,
        tx.period_ym,
        tx.tx_date,
        tx.kind,
        tx.category_id,
        tx.subcategory_id,
        tx.pocket_id,
        tx.pocket_direction,
        tx.amount_cop,
        tx.description,
        tx.payment_method,
        tx.registered_by_user_id,
        tx.registered_by_name,
        tx.created_at,
        tx.updated_at
      )
    );
  }

  for (const ck of p.monthly_checklist) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO monthly_checklist (id, period_ym, template_id, expected_amount_cop, status, transaction_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(ck.id, ck.period_ym, ck.template_id, ck.expected_amount_cop, ck.status, ck.transaction_id, ck.updated_at)
    );
  }

  for (const st of p.app_settings) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)`
      ).bind(st.key, st.value_json, st.updated_at)
    );
  }

  await env.DB.batch(stmts);
  logInfo('backup_restored', {
    by: user.id,
    transactions: p.transactions.length,
    categories: p.categories.length,
  });

  return json({
    ok: true,
    restored: {
      categories: p.categories.length,
      subcategories: p.subcategories.length,
      templates: p.recurring_templates.length,
      pockets: p.savings_pockets.length,
      transactions: p.transactions.length,
      checklist: p.monthly_checklist.length,
    },
  });
}

async function getAccessTokenFromRefresh(refreshToken: string, clientId: string, clientSecret: string): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`No se pudo renovar el acceso a Google Drive (${res.status}): ${text.slice(0, 180)}`);
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

async function findDriveFile(accessToken: string, query: string): Promise<string | null> {
  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', query);
  url.searchParams.set('fields', 'files(id,name)');
  url.searchParams.set('pageSize', '1');
  url.searchParams.set('spaces', 'drive');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Error buscando archivo en Drive (${res.status})`);
  }
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files?.[0]?.id ?? null;
}

async function ensureDriveFolder(accessToken: string, existingFolderId: string | null): Promise<string> {
  if (existingFolderId) {
    const check = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingFolderId)}?fields=id,trashed`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (check.ok) {
      const meta = (await check.json()) as { id: string; trashed?: boolean };
      if (!meta.trashed) return meta.id;
    }
  }

  const found = await findDriveFile(
    accessToken,
    `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  if (found) return found;

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`No se pudo crear la carpeta "${DRIVE_FOLDER_NAME}" en Google Drive (${createRes.status})`);
  }
  const folder = (await createRes.json()) as { id: string };
  return folder.id;
}

async function upsertDriveTextFile(
  accessToken: string,
  folderId: string,
  fileName: string,
  mimeType: string,
  content: string,
  knownFileId?: string | null
): Promise<string> {
  let fileId = knownFileId ?? null;
  if (!fileId) {
    fileId = await findDriveFile(
      accessToken,
      `name = '${fileName}' and '${folderId}' in parents and trashed = false`
    );
  }

  const boundary = `mesflow_${crypto.randomUUID().replace(/-/g, '')}`;
  const metadata = fileId
    ? { name: fileName, mimeType }
    : { name: fileName, mimeType, parents: [folderId] };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const endpoint = fileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id`;

  const res = await fetch(endpoint, {
    method: fileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error subiendo ${fileName} a Drive (${res.status}): ${errText.slice(0, 180)}`);
  }
  const uploaded = (await res.json()) as { id: string };
  return uploaded.id;
}

export async function runDriveBackup(
  env: Env,
  opts: { respectThrottle?: boolean } = {}
): Promise<{ ok: boolean; skipped?: boolean; error?: string; syncedAt?: string; folderId?: string }> {
  const secrets = getSecrets(env);
  if (!secrets.GOOGLE_CLIENT_ID || !secrets.GOOGLE_CLIENT_SECRET || !secrets.SESSION_SECRET) {
    return { ok: false, skipped: true, error: 'Google OAuth no está configurado.' };
  }

  const conn = await env.DB.prepare(
    `SELECT user_id, google_email, encrypted_refresh_token, drive_folder_id, csv_file_id, json_file_id, last_backup_at
     FROM drive_connections
     ORDER BY updated_at DESC
     LIMIT 1`
  ).first<{
    user_id: string;
    google_email: string;
    encrypted_refresh_token: string;
    drive_folder_id: string | null;
    csv_file_id: string | null;
    json_file_id: string | null;
    last_backup_at: string | null;
  }>();

  if (!conn) {
    return { ok: false, skipped: true, error: 'Aún no hay una cuenta de Google Drive vinculada.' };
  }

  if (opts.respectThrottle && conn.last_backup_at) {
    const elapsed = Date.now() - Date.parse(conn.last_backup_at);
    if (!Number.isNaN(elapsed) && elapsed < MIN_AUTO_SYNC_INTERVAL_MS) {
      return { ok: true, skipped: true };
    }
  }

  try {
    const refreshToken = await decryptSecret(conn.encrypted_refresh_token, secrets.SESSION_SECRET);
    const accessToken = await getAccessTokenFromRefresh(
      refreshToken,
      secrets.GOOGLE_CLIENT_ID,
      secrets.GOOGLE_CLIENT_SECRET
    );
    const folderId = await ensureDriveFolder(accessToken, conn.drive_folder_id);
    const [csv, payload] = await Promise.all([buildMovementsCsv(env), buildBackupPayload(env)]);
    const jsonContent = JSON.stringify(payload, null, 2);
    const currentYm = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 7);

    const [csvFileId, jsonFileId] = await Promise.all([
      upsertDriveTextFile(accessToken, folderId, 'mesflow_movimientos.csv', 'text/csv', csv, conn.csv_file_id),
      upsertDriveTextFile(accessToken, folderId, 'mesflow_respaldo_completo.json', 'application/json', jsonContent, conn.json_file_id),
    ]);

    // Monthly immutable-style checkpoint file (one per YYYY-MM)
    await upsertDriveTextFile(accessToken, folderId, `mesflow_${currentYm}.json`, 'application/json', jsonContent);

    const syncedAt = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE drive_connections
       SET drive_folder_id = ?, csv_file_id = ?, json_file_id = ?, last_backup_at = ?, last_backup_status = 'ok', last_backup_error = NULL, updated_at = ?
       WHERE user_id = ?`
    )
      .bind(folderId, csvFileId, jsonFileId, syncedAt, syncedAt, conn.user_id)
      .run();

    logInfo('drive_backup_ok', { folderId, txCount: payload.transactions.length });
    return { ok: true, syncedAt, folderId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logError('drive_backup_failed', err);
    await env.DB.prepare(
      `UPDATE drive_connections SET last_backup_status = 'error', last_backup_error = ?, updated_at = ? WHERE user_id = ?`
    )
      .bind(msg.slice(0, 300), new Date().toISOString(), conn.user_id)
      .run();
    return { ok: false, error: msg };
  }
}

export async function handleDriveSyncNow(env: Env): Promise<Response> {
  const result = await runDriveBackup(env, { respectThrottle: false });
  if (!result.ok) {
    return errorResponse(result.error ?? 'No se pudo respaldar en Google Drive.', result.skipped ? 400 : 502);
  }
  return json(result);
}

export function scheduleAutoBackup(env: Env, ctx: ExecutionContext): void {
  ctx.waitUntil(runDriveBackup(env, { respectThrottle: true }));
}
