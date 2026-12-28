import type { DriveStatus, HouseholdUser } from '@shared/types';
import { encryptSecret, generateId, pkceChallenge, randomToken, sha256Hex } from './crypto';
import { getSecrets, logError, logInfo } from './env';
import { errorResponse, htmlResponse, isLocalhost, json, parseCookies } from './http';

const SESSION_COOKIE = 'mesflow_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days
const GOOGLE_SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.file';

function buildSessionCookie(token: string, url: URL, maxAge = SESSION_MAX_AGE_SEC): string {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookie(url: URL): string {
  return buildSessionCookie('', url, 0);
}

export function isOAuthConfigured(env: Env): boolean {
  const s = getSecrets(env);
  return Boolean(s.GOOGLE_CLIENT_ID && s.GOOGLE_CLIENT_SECRET && s.SESSION_SECRET);
}

export function isDevModeAvailable(env: Env, url: URL): boolean {
  const s = getSecrets(env);
  return isLocalhost(url) && Boolean(s.DEV_BYPASS_EMAIL);
}

export async function getSessionUser(request: Request, env: Env): Promise<HouseholdUser | null> {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const token = cookies.get(SESSION_COOKIE);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();

  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.display_name, u.role, u.is_active, u.created_at
     FROM sessions s
     INNER JOIN allowed_users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1
     LIMIT 1`
  )
    .bind(tokenHash, nowIso)
    .first<HouseholdUser>();

  return row ?? null;
}

export async function createSession(env: Env, userId: string): Promise<string> {
  const rawToken = randomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SEC * 1000).toISOString();

  await env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`
  )
    .bind(tokenHash, userId, expiresAt)
    .run();

  return rawToken;
}

export async function getDriveStatus(env: Env): Promise<DriveStatus> {
  const row = await env.DB.prepare(
    `SELECT google_email, drive_folder_id, last_backup_at, last_backup_status, last_backup_error
     FROM drive_connections
     ORDER BY updated_at DESC
     LIMIT 1`
  ).first<{
    google_email: string;
    drive_folder_id: string | null;
    last_backup_at: string | null;
    last_backup_status: string | null;
    last_backup_error: string | null;
  }>();

  if (!row) {
    return {
      connected: false,
      google_email: null,
      drive_folder_id: null,
      last_backup_at: null,
      last_backup_status: null,
      last_backup_error: null,
    };
  }
  return {
    connected: true,
    google_email: row.google_email,
    drive_folder_id: row.drive_folder_id,
    last_backup_at: row.last_backup_at,
    last_backup_status: row.last_backup_status,
    last_backup_error: row.last_backup_error,
  };
}

export async function handleAuthMe(request: Request, env: Env, url: URL): Promise<Response> {
  const user = await getSessionUser(request, env);
  const driveStatus = user ? await getDriveStatus(env) : null;
  return json({
    authenticated: Boolean(user),
    user,
    oauthConfigured: isOAuthConfigured(env),
    devModeAvailable: isDevModeAvailable(env, url),
    driveStatus,
  });
}

export async function handleDevLogin(request: Request, env: Env, url: URL): Promise<Response> {
  if (!isDevModeAvailable(env, url)) {
    return errorResponse('El modo local solo está habilitado en localhost.', 403);
  }
  const secrets = getSecrets(env);
  const email = secrets.DEV_BYPASS_EMAIL!.toLowerCase();

  let user = await env.DB.prepare(
    `SELECT id, email, display_name, role, is_active, created_at FROM allowed_users WHERE LOWER(email) = ? LIMIT 1`
  )
    .bind(email)
    .first<HouseholdUser>();

  if (!user) {
    const newId = generateId('usr');
    await env.DB.prepare(
      `INSERT INTO allowed_users (id, email, display_name, role, is_active) VALUES (?, ?, ?, 'admin', 1)`
    )
      .bind(newId, email, 'Santiago')
      .run();
    user = await env.DB.prepare(
      `SELECT id, email, display_name, role, is_active, created_at FROM allowed_users WHERE id = ?`
    )
      .bind(newId)
      .first<HouseholdUser>();
  }

  if (!user || user.is_active !== 1) {
    return errorResponse('El usuario local no está activo.', 403);
  }

  const token = await createSession(env, user.id);
  logInfo('dev_login_success', { userId: user.id });
  return json({ ok: true, user }, 200, { 'Set-Cookie': buildSessionCookie(token, url) });
}

export async function handleGoogleStart(env: Env, url: URL): Promise<Response> {
  const secrets = getSecrets(env);
  if (!secrets.GOOGLE_CLIENT_ID || !secrets.GOOGLE_CLIENT_SECRET || !secrets.SESSION_SECRET) {
    return htmlResponse(
      `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>MesFlow - OAuth pendiente</title></head>
      <body style="font-family:system-ui;padding:2rem;max-width:600px;margin:auto;line-height:1.6">
        <h2>Falta configurar Google OAuth</h2>
        <p>Agrega los secretos <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code> y <code>SESSION_SECRET</code> en Cloudflare Workers para activar el inicio de sesión con Google y el respaldo automático en Drive.</p>
        <p><a href="/">Volver a MesFlow</a></p>
      </body></html>`,
      503
    );
  }

  const state = randomToken(24);
  const codeVerifier = randomToken(48);
  const codeChallenge = await pkceChallenge(codeVerifier);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  // Clean expired states opportunistically
  await env.DB.prepare(`DELETE FROM oauth_states WHERE expires_at < ?`).bind(new Date().toISOString()).run();
  await env.DB.prepare(`INSERT INTO oauth_states (state, code_verifier, expires_at) VALUES (?, ?, ?)`)
    .bind(state, codeVerifier, expiresAt)
    .run();

  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const existingDrive = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM drive_connections`).first<{ cnt: number }>();
  const forceConsent = url.searchParams.get('connect_drive') === '1' || (existingDrive?.cnt ?? 0) === 0;

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', secrets.GOOGLE_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', GOOGLE_SCOPES);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  if (forceConsent) {
    authUrl.searchParams.set('prompt', 'consent');
  }

  return Response.redirect(authUrl.toString(), 302);
}

export async function handleGoogleCallback(env: Env, url: URL): Promise<Response> {
  const secrets = getSecrets(env);
  if (!secrets.GOOGLE_CLIENT_ID || !secrets.GOOGLE_CLIENT_SECRET || !secrets.SESSION_SECRET) {
    return errorResponse('Google OAuth no está configurado.', 503);
  }

  const errParam = url.searchParams.get('error');
  if (errParam) {
    return htmlResponse(
      `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Acceso cancelado</title></head>
      <body style="font-family:system-ui;padding:2rem;max-width:520px;margin:auto;text-align:center">
        <h2>Inicio de sesión cancelado</h2>
        <p>Google devolvió: ${errParam.replace(/[<>&"]/g, '')}</p>
        <p><a href="/">Volver a intentar</a></p>
      </body></html>`,
      400
    );
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) {
    return errorResponse('Faltan parámetros OAuth (code/state).', 400);
  }

  const stateRow = await env.DB.prepare(
    `SELECT state, code_verifier, expires_at FROM oauth_states WHERE state = ? LIMIT 1`
  )
    .bind(state)
    .first<{ state: string; code_verifier: string; expires_at: string }>();

  if (!stateRow || stateRow.expires_at < new Date().toISOString()) {
    return errorResponse('La sesión de autorización expiró. Intenta nuevamente.', 400);
  }

  await env.DB.prepare(`DELETE FROM oauth_states WHERE state = ?`).bind(state).run();

  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: secrets.GOOGLE_CLIENT_ID,
      client_secret: secrets.GOOGLE_CLIENT_SECRET,
      code,
      code_verifier: stateRow.code_verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    logError('google_token_exchange_failed', errText.slice(0, 300));
    return errorResponse('No se pudo validar la autorización con Google.', 502);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    scope?: string;
  };

  const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userRes.ok) {
    return errorResponse('No se pudo obtener tu perfil de Google.', 502);
  }

  const profile = (await userRes.json()) as {
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  const email = profile.email?.trim().toLowerCase();
  if (!email || !profile.email_verified) {
    return errorResponse('Tu correo de Google no está verificado.', 403);
  }

  // Ensure initial admin exists if table is empty
  const userCount = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM allowed_users`).first<{ cnt: number }>();
  if ((userCount?.cnt ?? 0) === 0 && env.INITIAL_ADMIN_EMAIL.trim().toLowerCase() === email) {
    await env.DB.prepare(
      `INSERT INTO allowed_users (id, email, display_name, role, is_active) VALUES ('usr_santiago', ?, ?, 'admin', 1)`
    )
      .bind(email, profile.name?.split(' ')[0] ?? 'Santiago')
      .run();
  }

  const user = await env.DB.prepare(
    `SELECT id, email, display_name, role, is_active, created_at FROM allowed_users WHERE LOWER(email) = ? AND is_active = 1 LIMIT 1`
  )
    .bind(email)
    .first<HouseholdUser>();

  if (!user) {
    logInfo('unauthorized_login_attempt', { email });
    return htmlResponse(
      `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acceso restringido</title></head>
      <body style="font-family:system-ui;background:#0f172a;color:#f8fafc;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1.5rem;margin:0">
        <div style="background:#1e293b;padding:2rem;border-radius:1rem;max-width:440px;text-align:center;border:1px solid #334155">
          <h2 style="margin-top:0;color:#fca5a5">Correo no autorizado</h2>
          <p style="color:#cbd5e1">El correo <strong>${email.replace(/[<>&"]/g, '')}</strong> no está en la lista blanca de este hogar de MesFlow.</p>
          <p style="color:#94a3b8;font-size:0.9rem">Pide al administrador del hogar que agregue tu correo en la pestaña <strong>Ahorros y Hogar</strong>.</p>
          <a href="/" style="display:inline-block;margin-top:1rem;background:#10b981;color:#022c22;padding:0.65rem 1.25rem;border-radius:0.6rem;text-decoration:none;font-weight:600">Volver</a>
        </div>
      </body></html>`,
      403
    );
  }

  // Save encrypted refresh_token for automatic Google Drive backups
  if (tokenData.refresh_token && tokenData.scope?.includes('drive.file')) {
    const encrypted = await encryptSecret(tokenData.refresh_token, secrets.SESSION_SECRET);
    await env.DB.prepare(
      `INSERT INTO drive_connections (user_id, google_email, encrypted_refresh_token, updated_at)
       VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
       ON CONFLICT(user_id) DO UPDATE SET
         google_email = excluded.google_email,
         encrypted_refresh_token = excluded.encrypted_refresh_token,
         last_backup_error = NULL,
         updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`
    )
      .bind(user.id, email, encrypted)
      .run();
    logInfo('drive_connection_saved', { userId: user.id });
  }

  const sessionToken = await createSession(env, user.id);
  logInfo('google_login_success', { userId: user.id, role: user.role });

  return new Response(null, {
    status: 302,
    headers: {
      Location: '/',
      'Set-Cookie': buildSessionCookie(sessionToken, url),
    },
  });
}

export async function handleLogout(request: Request, env: Env, url: URL): Promise<Response> {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const token = cookies.get(SESSION_COOKIE);
  if (token) {
    const hash = await sha256Hex(token);
    await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(hash).run();
  }
  return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie(url) });
}
