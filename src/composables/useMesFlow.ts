import { computed, ref } from 'vue';
import { defaultActivePeriod, shiftPeriod } from '@shared/finance';
import type {
  BootstrapPayload,
  Category,
  ChecklistItem,
  DashboardData,
  DriveStatus,
  GoalsSetting,
  HouseholdUser,
  RecurringTemplate,
  SavingsPocket,
  Subcategory,
  TransactionRecord,
} from '@shared/types';
import { ApiError, apiRequest } from '../lib/api';
import { useDialog } from './useDialog';

export type ActiveTab = 'dashboard' | 'checklist' | 'transactions' | 'categories' | 'savings' | 'settings';

export function useMesFlow() {
  const authChecked = ref(false);
  const authenticated = ref(false);
  const oauthConfigured = ref(false);
  const devModeAvailable = ref(false);
  const loading = ref(false);
  const busy = ref(false);
  const dialog = useDialog();

  const activeTab = ref<ActiveTab>('dashboard');
  const periodYm = ref<string>(defaultActivePeriod());

  const user = ref<HouseholdUser | null>(null);
  const driveStatus = ref<DriveStatus>({
    connected: false,
    google_email: null,
    drive_folder_id: null,
    last_backup_at: null,
    last_backup_status: null,
    last_backup_error: null,
  });

  const categories = ref<Category[]>([]);
  const subcategories = ref<Subcategory[]>([]);
  const templates = ref<RecurringTemplate[]>([]);
  const pockets = ref<SavingsPocket[]>([]);
  const goalsSetting = ref<GoalsSetting>({
    chia_target_cop: 531_440_000,
    emergency_target_cop: 20_000_000,
    plan_start_ym: '2027-01',
    plan_end_ym: '2031-12',
    monthly_savings_target_cop: 2_500_000,
  });
  const householdUsers = ref<HouseholdUser[]>([]);
  const checklist = ref<ChecklistItem[]>([]);
  const transactions = ref<TransactionRecord[]>([]);
  const dashboard = ref<DashboardData | null>(null);

  function showToast(text: string, type: 'ok' | 'error' | 'info' = 'ok', detail?: string) {
    dialog.pushToast(text, type, detail);
  }

  function applyBootstrap(data: BootstrapPayload) {
    user.value = data.user;
    oauthConfigured.value = data.oauthConfigured;
    driveStatus.value = data.driveStatus;
    categories.value = data.categories;
    subcategories.value = data.subcategories;
    templates.value = data.templates;
    pockets.value = data.pockets;
    goalsSetting.value = data.goalsSetting;
    householdUsers.value = data.householdUsers;
    checklist.value = data.checklist;
    transactions.value = data.transactions;
    dashboard.value = data.dashboard;
    authenticated.value = true;
  }

  async function checkSession() {
    try {
      const me = await apiRequest<{
        authenticated: boolean;
        user: HouseholdUser | null;
        oauthConfigured: boolean;
        devModeAvailable: boolean;
        driveStatus: DriveStatus | null;
      }>('/api/auth/me');

      oauthConfigured.value = me.oauthConfigured;
      devModeAvailable.value = me.devModeAvailable;
      if (me.authenticated) {
        user.value = me.user;
        if (me.driveStatus) driveStatus.value = me.driveStatus;
        authenticated.value = true;
        await reload(periodYm.value);
      } else {
        authenticated.value = false;
      }
    } catch {
      authenticated.value = false;
    } finally {
      authChecked.value = true;
    }
  }

  async function reload(targetPeriod = periodYm.value) {
    loading.value = true;
    try {
      const data = await apiRequest<BootstrapPayload>(`/api/bootstrap?period=${encodeURIComponent(targetPeriod)}`);
      applyBootstrap(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        authenticated.value = false;
        user.value = null;
      } else {
        showToast(err instanceof Error ? err.message : 'Error cargando datos', 'error');
      }
    } finally {
      loading.value = false;
    }
  }

  async function setPeriod(nextPeriod: string) {
    periodYm.value = nextPeriod;
    await reload(nextPeriod);
  }

  async function changeMonth(delta: number) {
    await setPeriod(shiftPeriod(periodYm.value, delta));
  }

  async function devLogin() {
    busy.value = true;
    try {
      await apiRequest('/api/auth/dev-login', { method: 'POST' });
      await reload(periodYm.value);
      showToast('Sesión local iniciada');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo iniciar sesión', 'error');
    } finally {
      busy.value = false;
    }
  }

  async function logout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      authenticated.value = false;
      user.value = null;
      dashboard.value = null;
    }
  }

  async function runAction<T>(fn: () => Promise<T>, okMsg?: string): Promise<boolean> {
    busy.value = true;
    try {
      await fn();
      await reload(periodYm.value);
      if (okMsg) showToast(okMsg, 'ok');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar', 'error');
      return false;
    } finally {
      busy.value = false;
    }
  }

  async function quickCreateCategory(payload: {
    name: string;
    kind: Category['kind'];
    color: string;
    monthly_budget_cop: number | null;
    force?: boolean;
  }): Promise<Category | null> {
    busy.value = true;
    try {
      const res = await apiRequest<{ category: Category }>('/api/categories', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.category) {
        categories.value = [...categories.value, res.category];
        showToast(`Categoría "${res.category.name}" creada`, 'ok');
        void reload(periodYm.value);
        return res.category;
      }
      return null;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la categoría', 'error');
      return null;
    } finally {
      busy.value = false;
    }
  }

  async function quickCreateSubcategory(payload: {
    category_id: string;
    name: string;
    monthly_budget_cop: number | null;
    force?: boolean;
  }): Promise<Subcategory | null> {
    busy.value = true;
    try {
      const res = await apiRequest<{ subcategory: Subcategory }>('/api/subcategories', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.subcategory) {
        subcategories.value = [...subcategories.value, res.subcategory];
        showToast(`Subcategoría "${res.subcategory.name}" creada`, 'ok');
        void reload(periodYm.value);
        return res.subcategory;
      }
      return null;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la subcategoría', 'error');
      return null;
    } finally {
      busy.value = false;
    }
  }

  const categoryMap = computed(() => new Map(categories.value.map((c) => [c.id, c])));
  const subcategoryMap = computed(() => new Map(subcategories.value.map((s) => [s.id, s])));
  const pocketMap = computed(() => new Map(pockets.value.map((p) => [p.id, p])));

  return {
    authChecked,
    authenticated,
    oauthConfigured,
    devModeAvailable,
    loading,
    busy,
    activeTab,
    periodYm,
    user,
    driveStatus,
    categories,
    subcategories,
    templates,
    pockets,
    goalsSetting,
    householdUsers,
    checklist,
    transactions,
    dashboard,
    categoryMap,
    subcategoryMap,
    pocketMap,
    showToast,
    checkSession,
    reload,
    setPeriod,
    changeMonth,
    devLogin,
    logout,
    runAction,
    quickCreateCategory,
    quickCreateSubcategory,
  };
}
