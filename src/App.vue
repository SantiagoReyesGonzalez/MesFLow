<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Database,
  LayoutGrid,
  LogOut,
  Plus,
  Receipt,
  Settings,
  SlidersHorizontal,
  Target,
} from 'lucide-vue-next';
import { defaultActivePeriod, formatPeriodLabel } from '@shared/finance';
import type { Category, EntryKind, GoalsSetting, Subcategory, TransactionRecord } from '@shared/types';
import BaseChecklistView from './components/BaseChecklistView.vue';
import CategoriesView from './components/CategoriesView.vue';
import DashboardView from './components/DashboardView.vue';
import LoginView from './components/LoginView.vue';
import QuickEntryModal from './components/QuickEntryModal.vue';
import SavingsAndBackupView from './components/SavingsAndBackupView.vue';
import SettingsView from './components/SettingsView.vue';
import TransactionsView from './components/TransactionsView.vue';
import UiDialogHost from './components/UiDialogHost.vue';
import { useMesFlow, type ActiveTab } from './composables/useMesFlow';
import { apiRequest } from './lib/api';

const app = useMesFlow();

const entryOpen = ref(false);
const editingTx = ref<TransactionRecord | null>(null);
const entryInitialKind = ref<EntryKind>('variable_expense');
const entryInitialPocketId = ref<string | null>(null);

const navItems: Array<{ id: ActiveTab; label: string; shortLabel: string; subtitle: string; icon: unknown }> = [
  { id: 'dashboard', label: 'Resumen', shortLabel: 'Resumen', subtitle: 'Panorama del mes, flujo de caja y metas 2031', icon: LayoutGrid },
  { id: 'checklist', label: 'Gastos Base', shortLabel: 'Base', subtitle: 'Pagos fijos mensuales y vencimientos', icon: CalendarClock },
  { id: 'transactions', label: 'Movimientos', shortLabel: 'Movim.', subtitle: 'Historial completo y búsqueda por persona', icon: Receipt },
  { id: 'categories', label: 'Presupuesto', shortLabel: 'Categorías', subtitle: 'Categorías, subcategorías, topes y plantilla fija', icon: SlidersHorizontal },
  { id: 'savings', label: 'Metas', shortLabel: 'Metas', subtitle: 'Bolsillos de ahorro, patrimonio y meta Casa Chía 2031', icon: Target },
  { id: 'settings', label: 'Configuración', shortLabel: 'Ajustes', subtitle: 'Respaldos en Google Drive, Excel y miembros del hogar', icon: Settings },
];

const mobileNavItems = computed(() => navItems.filter((n) => n.id !== 'settings'));

const currentNav = computed(() => navItems.find((n) => n.id === app.activeTab.value) ?? navItems[0]);
const pendingCount = computed(() => app.checklist.value.filter((i) => i.status === 'pending').length);
const defaultPeriod = computed(() => defaultActivePeriod(app.goalsSetting.value.plan_start_ym));
const isCurrentMonth = computed(() => app.periodYm.value === defaultPeriod.value);

function openNewEntry(kind: EntryKind = 'variable_expense', pocketId: string | null = null) {
  editingTx.value = null;
  entryInitialKind.value = kind;
  entryInitialPocketId.value = pocketId;
  entryOpen.value = true;
}

function openEditEntry(tx: TransactionRecord) {
  editingTx.value = tx;
  entryOpen.value = true;
}

async function handleSaveEntry(payload: {
  id?: string;
  tx_date: string;
  kind: EntryKind;
  category_id: string;
  subcategory_id: string | null;
  pocket_id: string | null;
  pocket_direction: 1 | -1;
  amount_cop: number;
  description: string;
  payment_method: string | null;
}) {
  const { id, ...body } = payload;
  const ok = await app.runAction(
    () =>
      id
        ? apiRequest(`/api/transactions/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(body),
          })
        : apiRequest('/api/transactions', {
            method: 'POST',
            body: JSON.stringify(body),
          }),
    id ? 'Movimiento actualizado' : 'Movimiento guardado'
  );
  if (ok) entryOpen.value = false;
}

async function handleDeleteTx(id: string) {
  await app.runAction(() => apiRequest(`/api/transactions/${encodeURIComponent(id)}`, { method: 'DELETE' }), 'Movimiento eliminado');
}

async function handlePayChecklist(
  id: string,
  payload: { amount_cop: number; tx_date: string; payment_method: string; description: string }
) {
  await app.runAction(
    () => apiRequest(`/api/checklist/${encodeURIComponent(id)}/pay`, { method: 'POST', body: JSON.stringify(payload) }),
    'Gasto base marcado como pagado'
  );
}

async function handleReopenChecklist(id: string) {
  await app.runAction(
    () => apiRequest(`/api/checklist/${encodeURIComponent(id)}/reopen`, { method: 'POST' }),
    'Gasto base devuelto a pendiente'
  );
}

async function handleSkipChecklist(id: string) {
  await app.runAction(
    () => apiRequest(`/api/checklist/${encodeURIComponent(id)}/skip`, { method: 'POST' }),
    'Gasto base omitido este mes'
  );
}

async function handleCreateCategory(payload: {
  name: string;
  kind: EntryKind;
  color: string;
  monthly_budget_cop: number | null;
  force?: boolean;
  add_to_checklist?: boolean;
  due_day?: number;
}) {
  await app.runAction(
    () => apiRequest('/api/categories', { method: 'POST', body: JSON.stringify(payload) }),
    payload.add_to_checklist ? 'Categoría creada y agregada a Gastos Base' : 'Categoría creada'
  );
}

async function handleUpdateCategory(id: string, payload: Partial<Category>) {
  await app.runAction(
    () => apiRequest(`/api/categories/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
    'Categoría actualizada'
  );
}

async function handleCreateSubcategory(payload: { category_id: string; name: string; monthly_budget_cop: number | null; force?: boolean }) {
  await app.runAction(() => apiRequest('/api/subcategories', { method: 'POST', body: JSON.stringify(payload) }), 'Subcategoría agregada');
}

async function handleUpdateSubcategory(id: string, payload: Partial<Subcategory>) {
  await app.runAction(
    () => apiRequest(`/api/subcategories/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
    'Subcategoría actualizada'
  );
}

async function handleCreateTemplate(payload: {
  category_id: string;
  subcategory_id: string | null;
  title: string;
  default_amount_cop: number;
  due_day: number;
  default_paid_by?: string;
}) {
  await app.runAction(() => apiRequest('/api/templates', { method: 'POST', body: JSON.stringify(payload) }), 'Pago fijo agregado');
}

async function handleUpdateTemplate(
  id: string,
  payload: {
    category_id: string;
    subcategory_id: string | null;
    title: string;
    default_amount_cop: number;
    due_day: number;
    default_paid_by?: string;
  }
) {
  await app.runAction(
    () => apiRequest(`/api/templates/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
    'Gasto base actualizado'
  );
}

async function handleDeleteTemplate(id: string) {
  await app.runAction(() => apiRequest(`/api/templates/${encodeURIComponent(id)}`, { method: 'DELETE' }), 'Pago fijo desactivado');
}

async function handleUpdatePocketInitial(id: string, newInitial: number) {
  await app.runAction(
    () => apiRequest(`/api/pockets/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ initial_balance_cop: newInitial }) }),
    'Valor base del bolsillo actualizado'
  );
}

async function handleUpdateGoals(payload: GoalsSetting) {
  await app.runAction(() => apiRequest('/api/settings/goals', { method: 'PUT', body: JSON.stringify(payload) }), 'Metas actualizadas');
}

async function handleAddUser(payload: { email: string; display_name: string; role: 'admin' | 'member' }) {
  await app.runAction(() => apiRequest('/api/household/users', { method: 'POST', body: JSON.stringify(payload) }), 'Correo autorizado');
}

async function handleToggleUser(id: string, isActive: 0 | 1) {
  await app.runAction(
    () => apiRequest(`/api/household/users/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ is_active: isActive }) }),
    'Estado actualizado'
  );
}

async function handleDriveSync() {
  await app.runAction(() => apiRequest('/api/backup/drive-sync', { method: 'POST' }), 'Respaldo actualizado en Google Drive');
}

async function handleRestoreJson(payload: unknown) {
  await app.runAction(
    () => apiRequest('/api/backup/restore', { method: 'POST', body: JSON.stringify(payload) }),
    'Copia restaurada completamente'
  );
}

onMounted(() => {
  app.checkSession();
});
</script>

<template>
  <div v-if="!app.authChecked.value" class="min-h-screen bg-[#F6F7F9] text-[#606770] flex items-center justify-center text-sm font-medium">
    Cargando MesFlow...
  </div>

  <LoginView
    v-else-if="!app.authenticated.value"
    :oauth-configured="app.oauthConfigured.value"
    :dev-mode-available="app.devModeAvailable.value"
    :busy="app.busy.value"
    @dev-login="app.devLogin()"
  />

  <div v-else class="min-h-screen bg-[#F6F7F9] text-[#191C1F] flex flex-col lg:flex-row">
    <!-- Desktop Fixed Left Sidebar (Monarch Money Style) -->
    <aside class="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-[#E6E8EC] z-30">
      <div class="px-5 py-5 flex items-center gap-3">
        <img src="/icon.svg" alt="MesFlow" class="w-9 h-9 rounded-xl shadow-xs" />
        <div>
          <div class="font-display font-extrabold text-base tracking-tight text-[#191C1F] leading-none">MesFlow</div>
          <div class="text-[11px] text-[#7A828E] mt-1">Santiago y Laura</div>
        </div>
      </div>

      <div class="px-4 pb-3">
        <button
          type="button"
          @click="openNewEntry('variable_expense')"
          class="group mf-btn-primary w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold"
        >
          <Plus class="w-4 h-4 stroke-[2.5] transition-transform duration-200 group-hover:rotate-90" />
          <span>Agregar movimiento</span>
        </button>
      </div>

      <nav class="flex-1 px-3 py-2 space-y-1">
        <button
          v-for="item in navItems"
          :key="item.id"
          type="button"
          @click="app.activeTab.value = item.id"
          class="group relative w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-150"
          :class="
            app.activeTab.value === item.id
              ? 'bg-[#FFF2EC] text-[#D94E18] shadow-[inset_0_0_0_1px_rgba(255,105,45,0.14)]'
              : 'text-[#4F5662] hover:bg-[#F4F5F8] hover:text-[#191C1F] active:scale-[0.99]'
          "
        >
          <span
            v-if="app.activeTab.value === item.id"
            class="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[#FF692D]"
          />
          <span class="inline-flex items-center gap-3 transition-transform duration-150 group-hover:translate-x-0.5">
            <component
              :is="item.icon"
              class="w-[18px] h-[18px] transition-colors duration-150"
              :class="app.activeTab.value === item.id ? 'text-[#FF692D]' : 'text-[#8A929E] group-hover:text-[#191C1F]'"
            />
            <span>{{ item.label }}</span>
          </span>
          <span
            v-if="item.id === 'checklist' && pendingCount > 0"
            class="px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums transition-transform duration-150 group-hover:scale-105"
            :class="app.activeTab.value === 'checklist' ? 'bg-[#FF692D] text-white' : 'bg-amber-100 text-amber-800'"
          >
            {{ pendingCount }}
          </span>
        </button>
      </nav>

      <!-- Sidebar Footer: Drive Status & User -->
      <div class="p-4 border-t border-[#EFEFF2] space-y-3">
        <button
          type="button"
          @click="app.activeTab.value = 'settings'"
          class="group w-full text-left p-3 rounded-xl border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm flex items-center gap-2.5"
          :class="
            app.driveStatus.value.connected
              ? 'bg-emerald-50/70 border-emerald-200/80 hover:bg-emerald-50 hover:border-emerald-300'
              : 'bg-[#F8F9FB] border-[#E6E8EC] hover:bg-white hover:border-[#FFC5AD]'
          "
        >
          <Cloud v-if="app.driveStatus.value.connected" class="w-4 h-4 text-emerald-600 shrink-0 transition-transform duration-200 group-hover:scale-110" />
          <Database v-else class="w-4 h-4 text-[#FF692D] shrink-0 transition-transform duration-200 group-hover:scale-110" />
          <div class="min-w-0">
            <div class="text-xs font-bold text-[#191C1F] truncate">
              {{ app.driveStatus.value.connected ? 'Drive sincronizado' : 'SQL D1 activo' }}
            </div>
            <div class="text-[11px] text-[#606770] truncate group-hover:text-[#D94E18] transition-colors">
              {{ app.driveStatus.value.connected ? 'Copia automática activa' : 'Conectar copia Drive →' }}
            </div>
          </div>
        </button>

        <div class="flex items-center justify-between px-1">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-full bg-[#191C1F] text-white text-xs font-bold flex items-center justify-center shrink-0">
              {{ (app.user.value?.display_name ?? 'S').slice(0, 1).toUpperCase() }}
            </div>
            <div class="min-w-0">
              <div class="text-xs font-bold text-[#191C1F] truncate">{{ app.user.value?.display_name }}</div>
              <div class="text-[11px] text-[#7A828E] truncate">{{ app.user.value?.email }}</div>
            </div>
          </div>
          <button
            type="button"
            @click="app.logout()"
            title="Cerrar sesión"
            class="p-1.5 text-[#8A929E] hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-all duration-150 active:scale-95"
          >
            <LogOut class="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>

    <!-- Main Workspace Area -->
    <div class="flex-1 lg:pl-64 flex flex-col min-w-0 pb-24 lg:pb-10">
      <!-- Clean Top Header -->
      <header class="sticky top-0 z-20 bg-[#F6F7F9]/90 backdrop-blur-md border-b border-[#E6E8EC]/80">
        <div class="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <img src="/icon.svg" alt="MesFlow" class="w-8 h-8 rounded-lg lg:hidden shrink-0" />
            <div class="min-w-0">
              <h1 class="text-lg sm:text-xl font-extrabold tracking-tight text-[#191C1F] truncate">
                {{ currentNav.label }}
              </h1>
              <p class="hidden sm:block text-xs text-[#6B7280] truncate">{{ currentNav.subtitle }}</p>
            </div>
          </div>

          <!-- Month Switcher + Actions -->
          <div class="flex items-center gap-2 shrink-0">
            <div class="inline-flex items-center bg-white border border-[#E2E5EA] hover:border-[#CFD5DF] rounded-xl p-1 shadow-2xs transition-colors">
              <button
                type="button"
                @click="app.changeMonth(-1)"
                class="group p-1.5 text-[#606770] hover:text-[#191C1F] hover:bg-[#F3F4F6] rounded-lg transition-all active:scale-95"
                title="Mes anterior"
              >
                <ChevronLeft class="w-4 h-4 transition-transform duration-150 group-hover:-translate-x-0.5" />
              </button>
              <span class="px-2 sm:px-3 text-xs sm:text-sm font-bold text-[#191C1F] min-w-[108px] sm:min-w-[126px] text-center select-none">
                {{ formatPeriodLabel(app.periodYm.value) }}
              </span>
              <button
                type="button"
                @click="app.changeMonth(1)"
                class="group p-1.5 text-[#606770] hover:text-[#191C1F] hover:bg-[#F3F4F6] rounded-lg transition-all active:scale-95"
                title="Mes siguiente"
              >
                <ChevronRight class="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </button>
            </div>

            <button
              v-if="!isCurrentMonth"
              type="button"
              @click="app.setPeriod(defaultPeriod)"
              class="hidden sm:inline-flex px-3 py-2 rounded-xl mf-btn-secondary text-xs font-semibold"
            >
              Hoy
            </button>

            <button
              type="button"
              @click="app.activeTab.value = 'settings'"
              title="Configuración y respaldos"
              class="lg:hidden p-2 border rounded-xl transition"
              :class="
                app.activeTab.value === 'settings'
                  ? 'bg-[#FFF2EC] border-[#FF692D] text-[#D94E18]'
                  : 'bg-white border-[#E2E5EA] text-[#606770]'
              "
            >
              <Settings class="w-4 h-4" />
            </button>

            <button
              type="button"
              @click="app.logout()"
              title="Cerrar sesión"
              class="lg:hidden p-2 bg-white border border-[#E2E5EA] text-[#606770] rounded-xl"
            >
              <LogOut class="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <!-- Main Page Content -->
      <main class="max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 flex-1">
        <div v-if="app.loading.value && !app.dashboard.value" class="py-16 text-center text-sm text-[#6B7280]">
          Cargando información de {{ formatPeriodLabel(app.periodYm.value) }}...
        </div>

        <template v-else-if="app.dashboard.value">
          <DashboardView
            v-if="app.activeTab.value === 'dashboard'"
            :dashboard="app.dashboard.value"
            :checklist="app.checklist.value"
            :transactions="app.transactions.value"
            :categories="app.categories.value"
            :subcategories="app.subcategories.value"
            @go-checklist="app.activeTab.value = 'checklist'"
            @go-savings="app.activeTab.value = 'savings'"
            @go-transactions="app.activeTab.value = 'transactions'"
            @new-entry="(k) => openNewEntry(k)"
          />

          <BaseChecklistView
            v-else-if="app.activeTab.value === 'checklist'"
            :period-ym="app.periodYm.value"
            :checklist="app.checklist.value"
            :categories="app.categories.value"
            :subcategories="app.subcategories.value"
            :templates="app.templates.value"
            :busy="app.busy.value"
            @pay="handlePayChecklist"
            @reopen="handleReopenChecklist"
            @skip="handleSkipChecklist"
            @create-template="handleCreateTemplate"
            @update-template="handleUpdateTemplate"
            @delete-template="handleDeleteTemplate"
          />

          <TransactionsView
            v-else-if="app.activeTab.value === 'transactions'"
            :transactions="app.transactions.value"
            :categories="app.categories.value"
            :subcategories="app.subcategories.value"
            :pockets="app.pockets.value"
            :busy="app.busy.value"
            @new-entry="openNewEntry('variable_expense')"
            @edit="openEditEntry"
            @delete="handleDeleteTx"
          />

          <CategoriesView
            v-else-if="app.activeTab.value === 'categories'"
            :categories="app.categories.value"
            :subcategories="app.subcategories.value"
            :templates="app.templates.value"
            :busy="app.busy.value"
            @create-category="handleCreateCategory"
            @update-category="handleUpdateCategory"
            @create-subcategory="handleCreateSubcategory"
            @update-subcategory="handleUpdateSubcategory"
            @create-template="handleCreateTemplate"
            @delete-template="handleDeleteTemplate"
          />

          <SavingsAndBackupView
            v-else-if="app.activeTab.value === 'savings'"
            :goals="app.dashboard.value.goals"
            :goals-setting="app.goalsSetting.value"
            :busy="app.busy.value"
            @deposit-pocket="(pid) => openNewEntry('savings', pid)"
            @update-pocket-initial="handleUpdatePocketInitial"
            @update-goals="handleUpdateGoals"
          />

          <SettingsView
            v-else-if="app.activeTab.value === 'settings' && app.user.value"
            :household-users="app.householdUsers.value"
            :current-user="app.user.value"
            :drive-status="app.driveStatus.value"
            :oauth-configured="app.oauthConfigured.value"
            :busy="app.busy.value"
            @add-user="handleAddUser"
            @toggle-user="handleToggleUser"
            @drive-sync="handleDriveSync"
            @restore-json="handleRestoreJson"
          />
        </template>
      </main>
    </div>

    <!-- Mobile Floating Action Button -->
    <button
      type="button"
      @click="openNewEntry('variable_expense')"
      class="lg:hidden fixed right-4 bottom-20 z-40 w-14 h-14 rounded-full bg-[#FF692D] hover:bg-[#EA581C] text-white shadow-xl flex items-center justify-center active:scale-95 transition"
      aria-label="Agregar movimiento"
    >
      <Plus class="w-7 h-7 stroke-[2.5]" />
    </button>

    <!-- Mobile Bottom Navigation -->
    <nav class="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E6E8EC] pb-safe">
      <div class="grid grid-cols-5">
        <button
          v-for="item in mobileNavItems"
          :key="item.id"
          type="button"
          @click="app.activeTab.value = item.id"
          class="flex flex-col items-center justify-center py-2.5 gap-0.5 text-[10px] font-bold transition relative"
          :class="app.activeTab.value === item.id ? 'text-[#FF692D]' : 'text-[#8A929E]'"
        >
          <component :is="item.icon" class="w-5 h-5" />
          <span>{{ item.shortLabel }}</span>
        </button>
      </div>
    </nav>

    <!-- Quick Entry Modal -->
    <QuickEntryModal
      :open="entryOpen"
      :period-ym="app.periodYm.value"
      :categories="app.categories.value"
      :subcategories="app.subcategories.value"
      :pockets="app.pockets.value"
      :editing="editingTx"
      :initial-kind="entryInitialKind"
      :initial-pocket-id="entryInitialPocketId"
      :busy="app.busy.value"
      :on-quick-create-category="app.quickCreateCategory"
      :on-quick-create-subcategory="app.quickCreateSubcategory"
      @close="entryOpen = false"
      @save="handleSaveEntry"
    />
  </div>

  <!-- Global Monarch-style Modals & Toast Stack -->
  <UiDialogHost />
</template>
