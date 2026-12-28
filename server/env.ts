/**
 * Runtime secrets configured via `wrangler secret put` (prod) or `.dev.vars` (local).
 * Wrangler bindings (`DB`, `INITIAL_ADMIN_EMAIL`, `APP_NAME`) come directly from
 * the generated `Env` type produced by `wrangler types`.
 */
export interface RuntimeSecrets {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  DEV_BYPASS_EMAIL?: string;
}

export function getSecrets(env: Env): RuntimeSecrets {
  const bag = env as unknown as Record<string, unknown>;
  const str = (key: string): string | undefined => {
    const val = bag[key];
    return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
  };
  return {
    GOOGLE_CLIENT_ID: str('GOOGLE_CLIENT_ID'),
    GOOGLE_CLIENT_SECRET: str('GOOGLE_CLIENT_SECRET'),
    SESSION_SECRET: str('SESSION_SECRET'),
    DEV_BYPASS_EMAIL: str('DEV_BYPASS_EMAIL'),
  };
}

export function logInfo(event: string, data: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ level: 'info', event, ts: new Date().toISOString(), ...data }));
}

export function logError(event: string, error: unknown, data: Record<string, unknown> = {}): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error(JSON.stringify({ level: 'error', event, message, ts: new Date().toISOString(), ...data }));
}
