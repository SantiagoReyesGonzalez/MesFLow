import { currentBogotaPeriod } from '@shared/finance';
import { PeriodSchema } from '@shared/types';
import {
  getDriveStatus,
  getSessionUser,
  handleAuthMe,
  handleDevLogin,
  handleGoogleCallback,
  handleGoogleStart,
  handleLogout,
  isOAuthConfigured,
} from './auth';
import {
  handleDriveSyncNow,
  handleExportCsv,
  handleExportJson,
  handleRestoreBackup,
} from './backup';
import { logError, logInfo } from './env';
import { errorResponse, json } from './http';
import {
  handleCreateCategory,
  handleCreateSubcategory,
  handleUpdateCategory,
  handleUpdateSubcategory,
} from './routes/categories';
import {
  handleCreateTemplate,
  handleDeleteTemplate,
  handleGetChecklist,
  handlePayChecklistItem,
  handleReopenChecklistItem,
  handleSkipChecklistItem,
  handleUpdateTemplate,
} from './routes/checklist';
import { buildDashboardData } from './routes/dashboard';
import {
  handleAddHouseholdUser,
  handleCreatePocket,
  handleListHouseholdUsers,
  handleUpdateGoals,
  handleUpdateHouseholdUser,
  handleUpdatePocket,
} from './routes/pockets';
import {
  handleCreateTransaction,
  handleDeleteTransaction,
  handleListTransactions,
  handleUpdateTransaction,
} from './routes/transactions';

function resolvePeriod(url: URL): string {
  const raw = url.searchParams.get('period');
  if (raw && PeriodSchema.safeParse(raw).success) return raw;
  return currentBogotaPeriod();
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if (!pathname.startsWith('/api/')) {
      return new Response('Not Found', { status: 404 });
    }

    try {
      // Public health & auth endpoints
      if (pathname === '/api/health' && method === 'GET') {
        return json({ ok: true, app: env.APP_NAME, ts: new Date().toISOString() });
      }
      if (pathname === '/api/auth/me' && method === 'GET') {
        return handleAuthMe(request, env, url);
      }
      if (pathname === '/api/auth/dev-login' && method === 'POST') {
        return handleDevLogin(request, env, url);
      }
      if (pathname === '/api/auth/google/start' && method === 'GET') {
        return handleGoogleStart(env, url);
      }
      if (pathname === '/api/auth/google/callback' && method === 'GET') {
        return handleGoogleCallback(env, url);
      }
      if (pathname === '/api/auth/logout' && method === 'POST') {
        return handleLogout(request, env, url);
      }

      // All remaining /api/* endpoints require an authenticated allowlisted household user
      const user = await getSessionUser(request, env);
      if (!user) {
        return errorResponse('Inicia sesión para acceder a MesFlow.', 401);
      }

      // Bootstrap & Dashboard
      if (pathname === '/api/bootstrap' && method === 'GET') {
        const periodYm = resolvePeriod(url);
        const [bundle, driveStatus, usersRes] = await Promise.all([
          buildDashboardData(env, periodYm),
          getDriveStatus(env),
          env.DB.prepare(
            `SELECT id, email, display_name, role, is_active, created_at FROM allowed_users ORDER BY role ASC, created_at ASC`
          ).all(),
        ]);
        return json({
          user,
          periodYm,
          oauthConfigured: isOAuthConfigured(env),
          driveStatus,
          householdUsers: usersRes.results,
          ...bundle,
        });
      }

      if (pathname === '/api/dashboard' && method === 'GET') {
        const periodYm = resolvePeriod(url);
        const { dashboard } = await buildDashboardData(env, periodYm);
        return json({ dashboard });
      }

      // Transactions
      if (pathname === '/api/transactions' && method === 'GET') {
        return handleListTransactions(url, env);
      }
      if (pathname === '/api/transactions' && method === 'POST') {
        return handleCreateTransaction(request, env, ctx, user);
      }
      const txMatch = pathname.match(/^\/api\/transactions\/([^/]+)$/);
      if (txMatch) {
        const id = decodeURIComponent(txMatch[1]);
        if (method === 'PUT') return handleUpdateTransaction(id, request, env, ctx);
        if (method === 'DELETE') return handleDeleteTransaction(id, env, ctx);
      }

      // Checklist
      if (pathname === '/api/checklist' && method === 'GET') {
        return handleGetChecklist(resolvePeriod(url), env);
      }
      const ckAction = pathname.match(/^\/api\/checklist\/([^/]+)\/(pay|reopen|skip)$/);
      if (ckAction && method === 'POST') {
        const itemId = decodeURIComponent(ckAction[1]);
        const action = ckAction[2];
        if (action === 'pay') return handlePayChecklistItem(itemId, request, env, ctx, user);
        if (action === 'reopen') return handleReopenChecklistItem(itemId, env, ctx);
        if (action === 'skip') return handleSkipChecklistItem(itemId, env, ctx);
      }

      // Recurring Templates
      if (pathname === '/api/templates' && method === 'POST') {
        return handleCreateTemplate(request, env, ctx);
      }
      const tplMatch = pathname.match(/^\/api\/templates\/([^/]+)$/);
      if (tplMatch) {
        const id = decodeURIComponent(tplMatch[1]);
        if (method === 'PUT') return handleUpdateTemplate(id, request, env, ctx);
        if (method === 'DELETE') return handleDeleteTemplate(id, env, ctx);
      }

      // Categories & Subcategories
      if (pathname === '/api/categories' && method === 'POST') {
        return handleCreateCategory(request, env, ctx);
      }
      const catMatch = pathname.match(/^\/api\/categories\/([^/]+)$/);
      if (catMatch && method === 'PUT') {
        return handleUpdateCategory(decodeURIComponent(catMatch[1]), request, env, ctx);
      }
      if (pathname === '/api/subcategories' && method === 'POST') {
        return handleCreateSubcategory(request, env, ctx);
      }
      const subMatch = pathname.match(/^\/api\/subcategories\/([^/]+)$/);
      if (subMatch && method === 'PUT') {
        return handleUpdateSubcategory(decodeURIComponent(subMatch[1]), request, env, ctx);
      }

      // Pockets & Goals
      if (pathname === '/api/pockets' && method === 'POST') {
        return handleCreatePocket(request, env, ctx);
      }
      const pockMatch = pathname.match(/^\/api\/pockets\/([^/]+)$/);
      if (pockMatch && method === 'PUT') {
        return handleUpdatePocket(decodeURIComponent(pockMatch[1]), request, env, ctx);
      }
      if (pathname === '/api/settings/goals' && method === 'PUT') {
        return handleUpdateGoals(request, env, ctx);
      }

      // Household allowlist
      if (pathname === '/api/household/users' && method === 'GET') {
        return handleListHouseholdUsers(env);
      }
      if (pathname === '/api/household/users' && method === 'POST') {
        return handleAddHouseholdUser(request, env, ctx, user);
      }
      const usrMatch = pathname.match(/^\/api\/household\/users\/([^/]+)$/);
      if (usrMatch && method === 'PUT') {
        return handleUpdateHouseholdUser(decodeURIComponent(usrMatch[1]), request, env, ctx, user);
      }

      // Backups & Restore
      if (pathname === '/api/backup/export.csv' && method === 'GET') {
        return handleExportCsv(env);
      }
      if (pathname === '/api/backup/export.json' && method === 'GET') {
        return handleExportJson(env);
      }
      if (pathname === '/api/backup/restore' && method === 'POST') {
        return handleRestoreBackup(request, env, user);
      }
      if (pathname === '/api/backup/drive-sync' && method === 'POST') {
        return handleDriveSyncNow(env);
      }

      logInfo('api_not_found', { method, pathname });
      return errorResponse(`Ruta no encontrada: ${method} ${pathname}`, 404);
    } catch (err) {
      logError('unhandled_api_error', err, { method, pathname });
      return errorResponse('Ocurrió un error interno en MesFlow. Intenta nuevamente.', 500);
    }
  },
} satisfies ExportedHandler<Env>;
