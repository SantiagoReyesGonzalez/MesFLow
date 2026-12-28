<script setup lang="ts">
import { onMounted, ref } from 'vue';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Database,
  LayoutDashboard,
  List,
  LogOut,
  PiggyBank,
  Plus,
  Tags,
} from 'lucide-vue-next';
import { formatPeriodLabel } from '@shared/finance';
import type { Category, EntryKind, GoalsSetting, Subcategory, TransactionRecord } from '@shared/types';
import BaseChecklistView from './components/BaseChecklistView.vue';
import CategoriesView from './components/CategoriesView.vue';
import DashboardView from './components/DashboardView.vue';
import LoginView from './components/LoginView.vue';
import QuickEntryModal from './components/QuickEntryModal.vue';
import SavingsAndBackupView from './components/SavingsAndBackupView.vue';
import TransactionsView from './components/TransactionsView.vue';
import { useMesFlow, type ActiveTab } from './composables/useMesFlow';
import { apiRequest } from './lib/api';

const app = useMesFlow();

const entryOpen = ref(false);
const editingTx = ref<TransactionRecord | null>(null);
const entryInitialKind = ref<EntryKind>('variable_expense');
const entryInitialPocketId = ref<string | null>(null);

const navItems: Array<{ id: ActiveTab; label: string; icon: unknown }> = [
  { id: 'dashboard', label: 'Inicio', icon: LayoutDashboard },
  { id: 'checklist', label: 'Base', icon: CheckSquare },
  { id: 'transactions', label: 'Lista', icon: List },
  { id: 'categories', label: 'Categorías', icon: Tags },
  { id: 'savings', label: 'Ahorros', icon: PiggyBank },
];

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

async function handleCreateCategory(payload: { name: string; kind: EntryKind; color: string; monthly_budget_cop: number | null }) {
  await app.runAction(() => apiRequest('/api/categories', { method: 'POST', body: JSON.stringify(payload) }), 'Categoría creada');
}

async function handleUpdateCategory(id: string, payload: Partial<Category>) {
  await app.runAction(
    () => apiRequest(`/api/categories/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
    'Categoría actualizada'
  );
}

async function handleCreateSubcategory(payload: { category_id: string; name: string; monthly_budget_cop: number | null }) {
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
}) {
  await app.runAction(() => apiRequest('/api/templates', { method: 'POST', body: JSON.stringify(payload) }), 'Pago fijo agregado');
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
  <div v-if="!app.authChecked.value" class="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
    Cargando MesFlow...
  </div>

  <LoginView
    v-else-if="!app.authenticated.value"
    :oauth-configured="app.oauthConfigured.value"
    :dev-mode-available="app.devModeAvailable.value"
    :busy="app.busy.value"
    @dev-login="app.devLogin()"
  />

  <div v-else class="min-h-screen bg-slate-50 pb-24 sm:pb-10">
    <!-- Top Bar -->
    <header class="sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800">
      <div class="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <img src="/icon.svg" alt="MesFlow" class="w-8 h-8 rounded-lg" />
          <div>
            <h1 class="text-base font-extrabold leading-none">MesFlow</h1>
            <div class="flex items-center gap-1 text-[10px] text-slate-400 mt-0.5">
              <Cloud v-if="app.driveStatus.value.connected" class="w-3 h-3 text-emerald-400" />
              <Database v-else class="w-3 h-3 text-sky-400" />
              <span>{{ app.driveStatus.value.connected ? 'SQL + Drive' : 'SQL D1 activo' }}</span>
              <span v-if="app.user.value">· {{ app.user.value.display_name }}</span>
            </div>
          </div>
        </div>

        <!-- Month Switcher -->
        <div class="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-xl px-1.5 py-1">
          <button
            type="button"
            @click="app.changeMonth(-1)"
            class="p-1 text-slate-400 hover:text-white rounded-lg"
            title="Mes anterior"
          >
            <ChevronLeft class="w-4 h-4" />
          </button>
          <span class="text-xs sm:text-sm font-bold min-w-[106px] text-center">
            {{ formatPeriodLabel(app.periodYm.value) }}
          </span>
          <button
            type="button"
            @click="app.changeMonth(1)"
            class="p-1 text-slate-400 hover:text-white rounded-lg"
            title="Mes siguiente"
          >
            <ChevronRight class="w-4 h-4" />
          </button>
        </div>

        <div class="flex items-center gap-1.5">
          <button
            type="button"
            @click="openNewEntry('variable_expense')"
            class="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition"
          >
            <Plus class="w-4 h-4" /> Registrar
          </button>
          <button
            type="button"
            @click="app.logout()"
            title="Cerrar sesión"
            class="p-2 text-slate-400 hover:text-white rounded-lg"
          >
            <LogOut class="w-4 h-4" />
          </button>
        </div>
      </div>

      <!-- Desktop Tabs -->
      <nav class="hidden sm:block bg-slate-900/70 border-t border-slate-800/80">
        <div class="max-w-5xl mx-auto px-4 flex gap-1">
          <button
            v-for="item in navItems"
            :key="item.id"
            type="button"
            @click="app.activeTab.value = item.id"
            class="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition"
            :class="
              app.activeTab.value === item.id
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-white'
            "
          >
            <component :is="item.icon" class="w-4 h-4" />
            <span>{{ item.label }}</span>
          </button>
        </div>
      </nav>
    </header>

    <!-- Toast -->
    <div
      v-if="app.toast.value"
      class="fixed top-16 right-4 z-50 px-4 py-2.5 rounded-xl text-xs font-bold shadow-xl border"
      :class="
        app.toast.value.type === 'ok'
          ? 'bg-emerald-600 text-white border-emerald-500'
          : 'bg-rose-600 text-white border-rose-500'
      "
    >
      {{ app.toast.value.text }}
    </div>

    <!-- Main Content -->
    <main class="max-w-5xl mx-auto px-4 py-5">
      <div v-if="app.loading.value && !app.dashboard.value" class="py-12 text-center text-sm text-slate-500">
        Cargando tu mes...
      </div>

      <template v-else-if="app.dashboard.value">
        <DashboardView
          v-if="app.activeTab.value === 'dashboard'"
          :dashboard="app.dashboard.value"
          @go-checklist="app.activeTab.value = 'checklist'"
          @go-savings="app.activeTab.value = 'savings'"
        />

        <BaseChecklistView
          v-else-if="app.activeTab.value === 'checklist'"
          :period-ym="app.periodYm.value"
          :checklist="app.checklist.value"
          :busy="app.busy.value"
          @pay="handlePayChecklist"
          @reopen="handleReopenChecklist"
          @skip="handleSkipChecklist"
        />

        <TransactionsView
          v-else-if="app.activeTab.value === 'transactions'"
          :transactions="app.transactions.value"
          :categories="app.categories.value"
          :subcategories="app.subcategories.value"
          :pockets="app.pockets.value"
          :busy="app.busy.value"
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
          v-else-if="app.activeTab.value === 'savings' && app.user.value"
          :goals="app.dashboard.value.goals"
          :goals-setting="app.goalsSetting.value"
          :household-users="app.householdUsers.value"
          :current-user="app.user.value"
          :drive-status="app.driveStatus.value"
          :oauth-configured="app.oauthConfigured.value"
          :busy="app.busy.value"
          @deposit-pocket="(pid) => openNewEntry('savings', pid)"
          @update-pocket-initial="handleUpdatePocketInitial"
          @update-goals="handleUpdateGoals"
          @add-user="handleAddUser"
          @toggle-user="handleToggleUser"
          @drive-sync="handleDriveSync"
          @restore-json="handleRestoreJson"
        />
      </template>
    </main>

    <!-- Mobile Floating Action Button -->
    <button
      type="button"
      @click="openNewEntry('variable_expense')"
      class="sm:hidden fixed right-4 bottom-20 z-40 w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-xl flex items-center justify-center active:scale-95 transition"
      aria-label="Registrar movimiento"
    >
      <Plus class="w-7 h-7 stroke-[2.5]" />
    </button>

    <!-- Mobile Bottom Navigation -->
    <nav class="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 pb-safe">
      <div class="grid grid-cols-5">
        <button
          v-for="item in navItems"
          :key="item.id"
          type="button"
          @click="app.activeTab.value = item.id"
          class="flex flex-col items-center justify-center py-2.5 gap-0.5 text-[10px] font-bold transition"
          :class="app.activeTab.value === item.id ? 'text-emerald-600' : 'text-slate-400'"
        >
          <component :is="item.icon" class="w-5 h-5" />
          <span>{{ item.label }}</span>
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
      @close="entryOpen = false"
      @save="handleSaveEntry"
    />
  </div>
</template>
