<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ChevronDown,
  Home,
  Plus,
  ShieldCheck,
  TrendingUp,
} from 'lucide-vue-next';
import { formatCop, formatPeriodLabel } from '@shared/finance';
import type {
  Category,
  ChecklistItem,
  DashboardData,
  EntryKind,
  Subcategory,
  TransactionRecord,
} from '@shared/types';

const props = defineProps<{
  dashboard: DashboardData;
  checklist: ChecklistItem[];
  transactions: TransactionRecord[];
  categories: Category[];
  subcategories: Subcategory[];
}>();

const emit = defineEmits<{
  (e: 'go-checklist'): void;
  (e: 'go-savings'): void;
  (e: 'go-transactions'): void;
  (e: 'new-entry', kind: EntryKind): void;
}>();

const expandedCat = ref<string | null>(null);
const leakFilter = ref<'all' | 'variable_expense' | 'base_expense'>('all');
const hoveredMonth = ref<number | null>(null);
const hoveredSliceId = ref<string | null>(null);

const catMap = computed(() => new Map(props.categories.map((c) => [c.id, c])));
const subMap = computed(() => new Map(props.subcategories.map((s) => [s.id, s])));

const hasNoIncomeYet = computed(() => props.dashboard.summary.incomeCop === 0);

const freeStatusMeta = computed(() => {
  if (hasNoIncomeYet.value) {
    return {
      textClass: 'text-[#191C1F]',
      pillClass: 'bg-slate-100 text-slate-700',
      label: 'Registra ingresos del mes',
    };
  }
  const s = props.dashboard.summary.semaphoreStatus;
  if (s === 'green') {
    return {
      textClass: 'text-emerald-600',
      pillClass: 'bg-emerald-50 text-emerald-700',
      label: 'Mes en verde',
    };
  }
  if (s === 'yellow') {
    return {
      textClass: 'text-amber-600',
      pillClass: 'bg-amber-50 text-amber-800',
      label: 'Margen ajustado',
    };
  }
  return {
    textClass: 'text-rose-600',
    pillClass: 'bg-rose-50 text-rose-700',
    label: 'Por encima de ingresos',
  };
});

const totalBaseProjected = computed(
  () => props.dashboard.summary.basePaidCop + props.dashboard.summary.basePendingCop
);

const filteredLeaks = computed(() => {
  if (leakFilter.value === 'all') return props.dashboard.leaks;
  return props.dashboard.leaks.filter((l) => l.kind === leakFilter.value);
});

const leakAlertsCount = computed(() =>
  props.dashboard.leaks.filter((l) => l.alertLevel === 'over' || l.alertLevel === 'warning').length
);

const pendingPreview = computed(() =>
  props.checklist.filter((i) => i.status === 'pending').slice(0, 4)
);

const recentTx = computed(() => props.transactions.slice(0, 5));

// Cashflow 12-month chart helpers
const maxHistoryVal = computed(() => {
  let max = 1_000_000;
  for (const pt of props.dashboard.history) {
    const out = pt.baseExpenseCop + pt.variableExpenseCop;
    if (pt.incomeCop > max) max = pt.incomeCop;
    if (out > max) max = out;
    if (pt.savingsNetCop > max) max = pt.savingsNetCop;
  }
  // Round up cleanly to nearest million
  return Math.ceil(max / 1_000_000) * 1_000_000;
});

function shortMillions(val: number): string {
  if (val === 0) return '$0';
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(val % 1_000_000 === 0 ? 0 : 1)}M`;
  return `$${Math.round(val / 1000)}k`;
}

function pctHeight(val: number): number {
  if (val <= 0) return 0;
  return Math.max(4, Math.round((val / maxHistoryVal.value) * 100));
}

const activeHistoryPoint = computed(() => {
  if (hoveredMonth.value !== null) return props.dashboard.history[hoveredMonth.value] ?? null;
  return props.dashboard.history[props.dashboard.history.length - 1] ?? null;
});

// Spending Donut Chart
const donutSlices = computed(() => {
  const spentCats = props.dashboard.leaks
    .filter((l) => l.spentCop > 0)
    .sort((a, b) => b.spentCop - a.spentCop);
  const total = spentCats.reduce((acc, c) => acc + c.spentCop, 0);
  if (total === 0) return { total: 0, slices: [] as Array<{ id: string; name: string; color: string; amount: number; pct: number; dash: string; offset: number }> };

  const circumference = 2 * Math.PI * 44; // ~276.46
  let running = 0;
  const slices = spentCats.slice(0, 5).map((c) => {
    const pct = Math.round((c.spentCop / total) * 100);
    const len = (c.spentCop / total) * circumference;
    const slice = {
      id: c.id,
      name: c.name,
      color: c.color,
      amount: c.spentCop,
      pct,
      dash: `${len.toFixed(1)} ${circumference.toFixed(1)}`,
      offset: -running,
    };
    running += len;
    return slice;
  });
  return { total, slices };
});

const activeDonutSlice = computed(() =>
  hoveredSliceId.value ? donutSlices.value.slices.find((s) => s.id === hoveredSliceId.value) ?? null : null
);

// Ring stroke helper (r=26 -> circumference ~163.36)
const RING_CIRC = 2 * Math.PI * 26;
function ringOffset(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return RING_CIRC * (1 - clamped / 100);
}

// Monthly income allocation bar
const allocationBar = computed(() => {
  const inc = props.dashboard.summary.incomeCop;
  const base = totalBaseProjected.value;
  const vari = props.dashboard.summary.variableCop;
  const sav = props.dashboard.summary.savingsDepositsCop;
  const denom = Math.max(inc, base + vari + sav, 1);
  return {
    basePct: Math.round((base / denom) * 100),
    varPct: Math.round((vari / denom) * 100),
    savPct: Math.round((sav / denom) * 100),
  };
});

function toggleExpand(id: string) {
  expandedCat.value = expandedCat.value === id ? null : id;
}

function barSegments(spentCop: number, pendingCop: number, budgetCop: number | null) {
  if (!budgetCop || budgetCop <= 0) return { paidPct: 0, pendingPct: 0 };
  const paidPct = Math.min(100, Math.round((spentCop / budgetCop) * 100));
  const totalPct = Math.min(100, Math.round(((spentCop + pendingCop) / budgetCop) * 100));
  const pendingPct = Math.max(0, totalPct - paidPct);
  return { paidPct, pendingPct };
}
</script>

<template>
  <div class="space-y-6">
    <!-- Top 4-Card Monarch KPI Row -->
    <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <!-- KPI 1: Plata Libre Real -->
      <div class="mf-card mf-card-hover p-5 flex flex-col justify-between gap-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-[#6B7280]">Plata libre real hoy</span>
          <span :class="freeStatusMeta.pillClass" class="px-2 py-0.5 rounded-full text-[11px] font-bold">
            {{ freeStatusMeta.label }}
          </span>
        </div>
        <div>
          <div :class="freeStatusMeta.textClass" class="text-2xl sm:text-[28px] font-extrabold tabular-nums tracking-tight leading-none">
            {{ formatCop(props.dashboard.summary.freeMoneyCop) }}
          </div>
          <p class="text-[11px] text-[#7A828E] mt-2">
            Ya descuenta {{ formatCop(props.dashboard.summary.basePendingCop) }} en fijos pendientes.
          </p>
        </div>
      </div>

      <!-- KPI 2: Ingresos -->
      <div class="mf-card mf-card-hover p-5 flex flex-col justify-between gap-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-[#6B7280]">Ingresos del mes</span>
          <button
            type="button"
            @click="emit('new-entry', 'income')"
            class="group text-[11px] font-bold text-[#FF692D] hover:text-[#D94E18] hover:bg-[#FFF2EC] px-2 py-1 -mr-2 rounded-lg transition-all inline-flex items-center gap-0.5"
          >
            <Plus class="w-3 h-3 transition-transform duration-200 group-hover:rotate-90" /> Ingreso
          </button>
        </div>
        <div>
          <div class="text-2xl sm:text-[28px] font-extrabold tabular-nums tracking-tight text-[#191C1F] leading-none">
            {{ formatCop(props.dashboard.summary.incomeCop) }}
          </div>
          <p class="text-[11px] text-[#7A828E] mt-2">
            {{ hasNoIncomeYet ? 'Registra el salario de Santiago y Laura' : 'Sueldos, primas y extras registrados' }}
          </p>
        </div>
      </div>

      <!-- KPI 3: Gastos Base -->
      <div class="mf-card mf-card-hover p-5 flex flex-col justify-between gap-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-[#6B7280]">Gastos base del mes</span>
          <button
            type="button"
            @click="emit('go-checklist')"
            class="group text-[11px] font-bold text-[#4F5662] hover:text-[#191C1F] hover:bg-[#F3F4F6] px-2 py-1 -mr-2 rounded-lg transition-all inline-flex items-center gap-0.5"
          >
            Checklist <ArrowRight class="w-3 h-3 transition-transform duration-150 group-hover:translate-x-0.5" />
          </button>
        </div>
        <div>
          <div class="text-2xl sm:text-[28px] font-extrabold tabular-nums tracking-tight text-[#191C1F] leading-none">
            {{ formatCop(totalBaseProjected) }}
          </div>
          <div class="flex items-center gap-3 text-[11px] mt-2">
            <span class="text-emerald-700 font-semibold">Pagados {{ formatCop(props.dashboard.summary.basePaidCop) }}</span>
            <span class="text-amber-700 font-semibold">Pend. {{ formatCop(props.dashboard.summary.basePendingCop) }}</span>
          </div>
        </div>
      </div>

      <!-- KPI 4: Variables y Ahorro -->
      <div class="mf-card mf-card-hover p-5 flex flex-col justify-between gap-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-[#6B7280]">Variables y hormiga</span>
          <span class="text-[11px] font-semibold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">
            Ahorro: {{ formatCop(props.dashboard.summary.savingsNetCop) }}
          </span>
        </div>
        <div>
          <div class="text-2xl sm:text-[28px] font-extrabold tabular-nums tracking-tight text-[#191C1F] leading-none">
            {{ formatCop(props.dashboard.summary.variableCop) }}
          </div>
          <div class="h-1.5 bg-[#EFEFF2] rounded-full overflow-hidden flex mt-2.5">
            <div class="bg-[#191C1F] h-full transition-all duration-300" :style="{ width: `${allocationBar.basePct}%` }" title="Gastos base" />
            <div class="bg-[#FF692D] h-full transition-all duration-300" :style="{ width: `${allocationBar.varPct}%` }" title="Variables" />
            <div class="bg-emerald-500 h-full transition-all duration-300" :style="{ width: `${allocationBar.savPct}%` }" title="Ahorro" />
          </div>
        </div>
      </div>
    </section>

    <!-- Bento Row 1: Cash Flow 12-Month Chart (8 cols) + Goals Rings (4 cols) -->
    <section class="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <!-- Cash Flow Card -->
      <div class="xl:col-span-8 mf-card p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <TrendingUp class="w-4 h-4 text-[#FF692D]" />
              <h2 class="text-base font-bold text-[#191C1F]">Flujo de caja · Últimos 12 meses</h2>
            </div>
            <p class="text-xs text-[#7A828E] mt-0.5">
              Pasa el cursor o toca cualquier mes para comparar ingresos, gastos y ahorro real.
            </p>
          </div>
          <div class="flex items-center gap-3 text-xs text-[#606770]">
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Ingresos</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-xs bg-[#FF692D]" /> Gastos</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-xs bg-[#191C1F]" /> Ahorro</span>
          </div>
        </div>

        <!-- Active month hover readout -->
        <div
          v-if="activeHistoryPoint"
          class="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs bg-[#F8F9FB] border border-[#EFEFF2] rounded-xl px-3.5 py-2"
        >
          <span class="font-bold text-[#191C1F]">{{ formatPeriodLabel(activeHistoryPoint.periodYm) }}</span>
          <span class="text-[#606770]">Ingresos: <strong class="tabular-nums text-emerald-700">{{ formatCop(activeHistoryPoint.incomeCop) }}</strong></span>
          <span class="text-[#606770]">Gastos: <strong class="tabular-nums text-[#D94E18]">{{ formatCop(activeHistoryPoint.baseExpenseCop + activeHistoryPoint.variableExpenseCop) }}</strong></span>
          <span class="text-[#606770]">Ahorro: <strong class="tabular-nums text-[#191C1F]">{{ formatCop(activeHistoryPoint.savingsNetCop) }}</strong></span>
        </div>

        <!-- Bar Chart with Y-axis grid -->
        <div class="overflow-x-auto">
          <div class="min-w-[540px] flex gap-3 items-stretch">
            <div class="flex flex-col justify-between text-[10px] font-medium text-[#9AA2AE] tabular-nums pb-6 text-right w-10 shrink-0">
              <span>{{ shortMillions(maxHistoryVal) }}</span>
              <span>{{ shortMillions(maxHistoryVal / 2) }}</span>
              <span>$0</span>
            </div>
            <div class="flex-1 relative">
              <div class="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between pointer-events-none">
                <div class="border-t border-dashed border-[#E6E8EC]" />
                <div class="border-t border-dashed border-[#E6E8EC]" />
                <div class="border-t border-[#E6E8EC]" />
              </div>
              <div class="relative grid grid-cols-12 gap-1.5 h-44 items-end pt-1" @mouseleave="hoveredMonth = null">
                <button
                  v-for="(pt, idx) in props.dashboard.history"
                  :key="pt.periodYm"
                  type="button"
                  @mouseenter="hoveredMonth = idx"
                  @focus="hoveredMonth = idx"
                  @click="hoveredMonth = idx"
                  class="group flex flex-col items-center h-full justify-end gap-1.5 rounded-xl px-0.5 transition-all duration-150"
                  :class="
                    hoveredMonth === idx
                      ? 'bg-[#FFF5F0] ring-1 ring-[#FFD4C2]'
                      : hoveredMonth === null && idx === props.dashboard.history.length - 1
                        ? 'bg-[#F4F5F8] ring-1 ring-[#E6E8EC]'
                        : 'hover:bg-[#F7F8FA]'
                  "
                >
                  <div class="w-full flex items-end justify-center gap-0.5 flex-1">
                    <div
                      class="w-2 bg-emerald-500 rounded-t-xs transition-all duration-200 group-hover:brightness-105 group-hover:scale-x-110"
                      :style="{ height: `${pctHeight(pt.incomeCop)}%` }"
                    />
                    <div
                      class="w-2 bg-[#FF692D] rounded-t-xs transition-all duration-200 group-hover:brightness-105 group-hover:scale-x-110"
                      :style="{ height: `${pctHeight(pt.baseExpenseCop + pt.variableExpenseCop)}%` }"
                    />
                    <div
                      class="w-2 bg-[#191C1F] rounded-t-xs transition-all duration-200 group-hover:brightness-110 group-hover:scale-x-110"
                      :style="{ height: `${pctHeight(Math.max(0, pt.savingsNetCop))}%` }"
                    />
                  </div>
                  <span
                    class="text-[10px] whitespace-nowrap pb-1 transition-colors"
                    :class="
                      hoveredMonth === idx || (hoveredMonth === null && idx === props.dashboard.history.length - 1)
                        ? 'font-bold text-[#191C1F]'
                        : 'font-medium text-[#7A828E] group-hover:text-[#191C1F]'
                    "
                  >
                    {{ pt.label }}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 5-Year Goals Rings Card -->
      <div class="xl:col-span-4 mf-card p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-base font-bold text-[#191C1F]">Metas a 5 años</h2>
            <p class="text-xs text-[#7A828E]">Horizonte 2027–2031 sin deudas</p>
          </div>
          <button
            type="button"
            @click="emit('go-savings')"
            class="group text-xs font-bold text-[#FF692D] hover:text-[#D94E18] hover:bg-[#FFF2EC] px-2.5 py-1 -mr-2 rounded-lg transition-all inline-flex items-center gap-1"
          >
            <span>Bolsillos</span>
            <ArrowRight class="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
          </button>
        </div>

        <div class="space-y-3">
          <!-- Goal 1: Casa Chía -->
          <button
            type="button"
            @click="emit('go-savings')"
            class="group w-full text-left p-3.5 rounded-2xl bg-[#F8F9FB] hover:bg-white border border-[#EFEFF2] hover:border-emerald-300/80 hover:shadow-[0_8px_20px_-8px_rgba(16,185,129,0.22)] hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-4"
          >
            <div class="relative w-16 h-16 shrink-0 transition-transform duration-200 group-hover:scale-105">
              <svg viewBox="0 0 64 64" class="w-16 h-16 -rotate-90">
                <circle cx="32" cy="32" r="26" fill="none" stroke="#E6E8EC" stroke-width="6" />
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke="#10B981"
                  stroke-width="6"
                  stroke-linecap="round"
                  :stroke-dasharray="RING_CIRC"
                  :stroke-dashoffset="ringOffset(props.dashboard.goals.chiaProgressPct)"
                />
              </svg>
              <span class="absolute inset-0 flex items-center justify-center text-xs font-extrabold tabular-nums text-[#191C1F]">
                {{ props.dashboard.goals.chiaProgressPct }}%
              </span>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5 text-sm font-bold text-[#191C1F] group-hover:text-emerald-700 transition-colors">
                <Home class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span class="truncate">Casa Chía 2031</span>
              </div>
              <div class="text-base font-extrabold tabular-nums text-[#191C1F] mt-0.5">
                {{ formatCop(props.dashboard.goals.totalPatrimonyChiaCop) }}
              </div>
              <div class="text-[11px] text-[#6B7280] mt-0.5">
                Meta {{ formatCop(props.dashboard.goals.chiaTargetCop) }} · Falta {{ formatCop(props.dashboard.goals.chiaRemainingCop) }}
              </div>
            </div>
          </button>

          <!-- Goal 2: Fondo Emergencia -->
          <button
            type="button"
            @click="emit('go-savings')"
            class="group w-full text-left p-3.5 rounded-2xl bg-[#F8F9FB] hover:bg-white border border-[#EFEFF2] hover:border-[#FFC5AD] hover:shadow-[0_8px_20px_-8px_rgba(255,105,45,0.22)] hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-4"
          >
            <div class="relative w-16 h-16 shrink-0 transition-transform duration-200 group-hover:scale-105">
              <svg viewBox="0 0 64 64" class="w-16 h-16 -rotate-90">
                <circle cx="32" cy="32" r="26" fill="none" stroke="#E6E8EC" stroke-width="6" />
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke="#FF692D"
                  stroke-width="6"
                  stroke-linecap="round"
                  :stroke-dasharray="RING_CIRC"
                  :stroke-dashoffset="ringOffset(props.dashboard.goals.emergencyProgressPct)"
                />
              </svg>
              <span class="absolute inset-0 flex items-center justify-center text-xs font-extrabold tabular-nums text-[#191C1F]">
                {{ props.dashboard.goals.emergencyProgressPct }}%
              </span>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5 text-sm font-bold text-[#191C1F] group-hover:text-[#D94E18] transition-colors">
                <ShieldCheck class="w-3.5 h-3.5 text-[#FF692D] shrink-0" />
                <span class="truncate">Fondo de Emergencia</span>
              </div>
              <div class="text-base font-extrabold tabular-nums text-[#191C1F] mt-0.5">
                {{ formatCop(props.dashboard.goals.emergencyPocketCop) }}
              </div>
              <div class="text-[11px] text-[#6B7280] mt-0.5">
                Meta antes del 2.º bebé: {{ formatCop(props.dashboard.goals.emergencyTargetCop) }}
              </div>
            </div>
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2.5 pt-1 text-xs">
          <div class="rounded-xl border border-[#EFEFF2] p-2.5">
            <div class="text-[11px] text-[#7A828E]">Ahorro líquido</div>
            <div class="font-extrabold tabular-nums text-[#191C1F] mt-0.5">{{ formatCop(props.dashboard.goals.liquidSavingsCop) }}</div>
          </div>
          <div class="rounded-xl border border-[#EFEFF2] p-2.5">
            <div class="text-[11px] text-[#7A828E]">Apto San Carlos</div>
            <div class="font-extrabold tabular-nums text-[#191C1F] mt-0.5">{{ formatCop(props.dashboard.goals.propertyEquityCop) }}</div>
          </div>
        </div>
      </div>
    </section>

    <!-- Bento Row 2: Budget & Leaks (7 cols) + Donut & Upcoming & Recent (5 cols) -->
    <section class="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <!-- Budget & Leak Detector -->
      <div class="xl:col-span-7 mf-card p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-base font-bold text-[#191C1F]">Presupuesto y Detector de Fugas</h2>
              <span
                v-if="leakAlertsCount > 0"
                class="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200"
              >
                <AlertTriangle class="w-3 h-3" /> {{ leakAlertsCount }}
              </span>
            </div>
            <p class="text-xs text-[#7A828E] mt-0.5">
              Comparado contra {{ formatPeriodLabel(props.dashboard.prevPeriodYm) }}. Toca una fila para ver subcategorías.
            </p>
          </div>

          <div class="inline-flex bg-[#F3F4F6] p-0.5 rounded-lg text-xs font-semibold">
            <button
              v-for="tab in [
                { v: 'all', l: 'Todas' },
                { v: 'variable_expense', l: 'Variables' },
                { v: 'base_expense', l: 'Base' },
              ]"
              :key="tab.v"
              type="button"
              @click="leakFilter = tab.v as 'all' | 'variable_expense' | 'base_expense'"
              class="px-2.5 py-1 rounded-md transition"
              :class="leakFilter === tab.v ? 'bg-white text-[#191C1F] shadow-2xs' : 'text-[#606770] hover:text-[#191C1F]'"
            >
              {{ tab.l }}
            </button>
          </div>
        </div>

        <div class="divide-y divide-[#EFEFF2]">
          <div v-for="cat in filteredLeaks" :key="cat.id" class="py-1.5 first:pt-0 last:pb-0">
            <button
              type="button"
              @click="toggleExpand(cat.id)"
              class="group w-full text-left space-y-2 px-3 py-2.5 -mx-3 w-[calc(100%+1.5rem)] rounded-xl hover:bg-[#F7F8FA] transition-all duration-150"
            >
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span
                    class="w-2.5 h-2.5 rounded-full shrink-0 transition-transform duration-150 group-hover:scale-125"
                    :style="{ backgroundColor: cat.color }"
                  />
                  <span class="text-sm font-semibold text-[#191C1F] truncate group-hover:text-[#FF692D] transition-colors">
                    {{ cat.name }}
                  </span>
                  <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F3F4F6] group-hover:bg-white text-[#606770] shrink-0 transition-colors">
                    {{ cat.kind === 'base_expense' ? 'Base' : 'Variable' }}
                  </span>
                </div>

                <div class="flex items-center gap-3 shrink-0">
                  <div class="text-right">
                    <div class="text-sm font-bold tabular-nums text-[#191C1F]">
                      {{ formatCop(cat.spentCop) }}
                      <span v-if="cat.budgetCop" class="text-xs font-normal text-[#8A929E]">
                        / {{ formatCop(cat.budgetCop) }}
                      </span>
                    </div>
                    <div class="flex items-center justify-end gap-2 text-[11px] tabular-nums flex-wrap">
                      <span v-if="cat.pendingCop > 0" class="text-[#7A828E] font-medium">
                        Pend. {{ formatCop(cat.pendingCop) }} ·
                      </span>
                      <span
                        v-if="cat.budgetCop"
                        class="font-semibold"
                        :class="
                          cat.projectedCop > cat.budgetCop
                            ? 'text-rose-600'
                            : cat.alertLevel === 'warning'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        "
                      >
                        {{
                          cat.projectedCop > cat.budgetCop
                            ? `Pasado ${formatCop(cat.projectedCop - cat.budgetCop)}`
                            : `Libres ${formatCop(cat.budgetCop - cat.projectedCop)}`
                        }}
                      </span>
                      <span
                        v-if="cat.deltaVsPrevCop !== 0"
                        class="inline-flex items-center gap-0.5 font-medium"
                        :class="cat.deltaVsPrevCop > 0 ? 'text-rose-600' : 'text-emerald-600'"
                      >
                        <ArrowUpRight v-if="cat.deltaVsPrevCop > 0" class="w-3 h-3" />
                        <ArrowDownRight v-else class="w-3 h-3" />
                        {{ formatCop(Math.abs(cat.deltaVsPrevCop)) }}
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    class="w-4 h-4 text-[#9AA2AE] group-hover:text-[#191C1F] transition-transform duration-200"
                    :class="expandedCat === cat.id ? 'rotate-180 text-[#FF692D]' : ''"
                  />
                </div>
              </div>

              <div v-if="cat.budgetCop" class="space-y-1">
                <div class="h-1.5 bg-[#EFEFF2] rounded-full overflow-hidden flex">
                  <div
                    v-if="barSegments(cat.spentCop, cat.pendingCop, cat.budgetCop).paidPct > 0"
                    class="h-full transition-all duration-300"
                    :class="
                      cat.alertLevel === 'over'
                        ? 'bg-rose-500'
                        : cat.alertLevel === 'warning'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    "
                    :style="{ width: `${barSegments(cat.spentCop, cat.pendingCop, cat.budgetCop).paidPct}%` }"
                  />
                  <div
                    v-if="barSegments(cat.spentCop, cat.pendingCop, cat.budgetCop).pendingPct > 0"
                    class="h-full transition-all duration-300"
                    :class="cat.alertLevel === 'over' ? 'bg-rose-300' : 'bg-[#CBD5E1]'"
                    :style="{ width: `${barSegments(cat.spentCop, cat.pendingCop, cat.budgetCop).pendingPct}%` }"
                    title="Recibos base pendientes programados"
                  />
                </div>
                <div v-if="cat.pendingCop > 0" class="flex items-center justify-between text-[10px] text-[#7A828E]">
                  <span>
                    Pagado: <strong class="text-[#4F5662] tabular-nums">{{ formatCop(cat.spentCop) }}</strong>
                    · Recibos pendientes: <strong class="text-[#4F5662] tabular-nums">{{ formatCop(cat.pendingCop) }}</strong>
                  </span>
                  <span class="tabular-nums font-semibold">{{ cat.budgetPct }}% comprometido</span>
                </div>
              </div>
            </button>

            <div
              v-if="expandedCat === cat.id && cat.subcategories.length > 0"
              class="mt-2.5 ml-5 pl-3 border-l-2 border-[#EFEFF2] space-y-1.5"
            >
              <div
                v-for="sub in cat.subcategories"
                :key="sub.id"
                class="flex items-center justify-between text-xs py-0.5"
              >
                <span class="text-[#5A626E]">{{ sub.name }}</span>
                <span class="tabular-nums font-semibold" :class="sub.alertLevel === 'over' ? 'text-rose-600' : 'text-[#191C1F]'">
                  {{ formatCop(sub.spentCop) }}
                  <span v-if="sub.budgetCop" class="text-[11px] font-normal text-[#9AA2AE]">
                    / {{ formatCop(sub.budgetCop) }}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right Column: Donut + Upcoming Bills + Recent Transactions -->
      <div class="xl:col-span-5 space-y-5">
        <!-- Spending Donut -->
        <div class="mf-card p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-[#191C1F]">Distribución de gastos reales</h3>
            <span class="text-xs text-[#7A828E]">{{ formatPeriodLabel(props.dashboard.periodYm) }}</span>
          </div>

          <div v-if="donutSlices.total === 0" class="py-5 text-center space-y-2.5">
            <p class="text-xs text-[#7A828E]">Todavía no has registrado gastos pagados en este mes.</p>
            <button
              type="button"
              @click="emit('new-entry', 'variable_expense')"
              class="group inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFF2EC] hover:bg-[#FF692D] text-[#D94E18] hover:text-white text-xs font-bold transition-all duration-200 hover:shadow-[0_6px_14px_-4px_rgba(255,105,45,0.4)] hover:-translate-y-0.5 active:scale-[0.98]"
            >
              <Plus class="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-90" /> Registrar primer gasto
            </button>
          </div>

          <div v-else class="flex items-center gap-5" @mouseleave="hoveredSliceId = null">
            <svg viewBox="0 0 112 112" class="w-28 h-28 shrink-0 overflow-visible">
              <circle cx="56" cy="56" r="44" fill="none" stroke="#EFEFF2" stroke-width="12" />
              <circle
                v-for="s in donutSlices.slices"
                :key="s.id"
                cx="56"
                cy="56"
                r="44"
                fill="none"
                :stroke="s.color"
                :stroke-width="hoveredSliceId === s.id ? 15 : 12"
                :stroke-dasharray="s.dash"
                :stroke-dashoffset="s.offset"
                transform="rotate(-90 56 56)"
                class="cursor-pointer transition-all duration-200"
                :style="{ opacity: hoveredSliceId && hoveredSliceId !== s.id ? 0.35 : 1 }"
                @mouseenter="hoveredSliceId = s.id"
              />
              <text x="56" y="54" text-anchor="middle" font-size="11" font-weight="800" fill="#191C1F">
                {{ shortMillions(activeDonutSlice ? activeDonutSlice.amount : donutSlices.total) }}
              </text>
              <text x="56" y="68" text-anchor="middle" font-size="8.5" fill="#7A828E">
                {{ activeDonutSlice ? `${activeDonutSlice.pct}%` : 'Gastado' }}
              </text>
            </svg>
            <div class="flex-1 space-y-1 text-xs min-w-0">
              <div
                v-for="s in donutSlices.slices"
                :key="s.id"
                @mouseenter="hoveredSliceId = s.id"
                class="flex items-center justify-between gap-2 px-2 py-1 -mx-2 rounded-lg cursor-pointer transition-all duration-150"
                :class="hoveredSliceId === s.id ? 'bg-[#F6F7F9] text-[#191C1F]' : 'hover:bg-[#F8F9FB]'"
              >
                <span class="flex items-center gap-1.5 truncate text-[#4F5662]">
                  <span
                    class="w-2.5 h-2.5 rounded-full shrink-0 transition-transform duration-150"
                    :class="hoveredSliceId === s.id ? 'scale-125' : ''"
                    :style="{ backgroundColor: s.color }"
                  />
                  <span class="truncate" :class="hoveredSliceId === s.id ? 'font-semibold text-[#191C1F]' : ''">{{ s.name }}</span>
                </span>
                <span class="tabular-nums font-bold text-[#191C1F] shrink-0">{{ s.pct }}%</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Upcoming Recurring Bills -->
        <div class="mf-card p-5 space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <CalendarClock class="w-4 h-4 text-[#FF692D]" />
              <h3 class="text-sm font-bold text-[#191C1F]">Próximos pagos base</h3>
            </div>
            <button
              type="button"
              @click="emit('go-checklist')"
              class="group text-xs font-bold text-[#FF692D] hover:text-[#D94E18] hover:bg-[#FFF2EC] px-2 py-1 -mr-2 rounded-lg transition-all inline-flex items-center gap-1"
            >
              <span>Ver todos</span>
              <ArrowRight class="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>

          <p v-if="pendingPreview.length === 0" class="text-xs text-emerald-700 bg-emerald-50 rounded-xl p-3 font-medium">
            Todos los pagos base de este mes están al día.
          </p>

          <div v-else class="divide-y divide-[#EFEFF2]">
            <button
              v-for="item in pendingPreview"
              :key="item.id"
              type="button"
              @click="emit('go-checklist')"
              class="group w-full text-left py-2.5 px-2.5 -mx-2.5 w-[calc(100%+1.25rem)] rounded-xl hover:bg-[#F7F8FA] transition-all duration-150 flex items-center justify-between gap-2 text-xs"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-10 py-1 text-center rounded-lg bg-[#F6F7F9] group-hover:bg-[#FFF2EC] border border-[#E6E8EC] group-hover:border-[#FFC5AD] text-[10px] font-bold text-[#4F5662] group-hover:text-[#D94E18] shrink-0 transition-colors">
                  Día {{ item.due_day }}
                </span>
                <span class="font-semibold text-[#191C1F] group-hover:text-[#FF692D] truncate transition-colors">{{ item.title }}</span>
              </div>
              <span class="font-bold tabular-nums text-[#191C1F] shrink-0">{{ formatCop(item.expected_amount_cop) }}</span>
            </button>
          </div>
        </div>

        <!-- Recent Movements -->
        <div class="mf-card p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-[#191C1F]">Últimos movimientos</h3>
            <button
              type="button"
              @click="emit('go-transactions')"
              class="group text-xs font-bold text-[#FF692D] hover:text-[#D94E18] hover:bg-[#FFF2EC] px-2 py-1 -mr-2 rounded-lg transition-all inline-flex items-center gap-1"
            >
              <span>Ver lista</span>
              <ArrowRight class="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>

          <p v-if="recentTx.length === 0" class="text-xs text-[#7A828E] py-2">
            Aún no hay movimientos registrados en {{ formatPeriodLabel(props.dashboard.periodYm) }}.
          </p>

          <div v-else class="divide-y divide-[#EFEFF2]">
            <button
              v-for="tx in recentTx"
              :key="tx.id"
              type="button"
              @click="emit('go-transactions')"
              class="group w-full text-left py-2.5 px-2.5 -mx-2.5 w-[calc(100%+1.25rem)] rounded-xl hover:bg-[#F7F8FA] transition-all duration-150 flex items-center justify-between gap-2 text-xs"
            >
              <div class="min-w-0">
                <div class="font-semibold text-[#191C1F] group-hover:text-[#FF692D] truncate transition-colors">
                  {{ tx.description || catMap.get(tx.category_id)?.name }}
                </div>
                <div class="text-[11px] text-[#7A828E] truncate">
                  {{ tx.tx_date }} · {{ tx.subcategory_id ? subMap.get(tx.subcategory_id)?.name : catMap.get(tx.category_id)?.name }} · {{ tx.registered_by_name }}
                </div>
              </div>
              <span
                class="font-bold tabular-nums shrink-0"
                :class="tx.kind === 'income' ? 'text-emerald-600' : tx.kind === 'savings' ? 'text-teal-700' : 'text-[#191C1F]'"
              >
                {{ tx.kind === 'income' ? '+' : tx.kind === 'savings' ? (tx.pocket_direction === 1 ? '+' : '-') : '-' }}{{ formatCop(tx.amount_cop) }}
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
