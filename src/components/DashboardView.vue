<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Home,
  ShieldCheck,
  TrendingUp,
} from 'lucide-vue-next';
import { formatCop, formatPeriodLabel } from '@shared/finance';
import type { DashboardData } from '@shared/types';

const props = defineProps<{
  dashboard: DashboardData;
}>();

const emit = defineEmits<{
  (e: 'go-checklist'): void;
  (e: 'go-savings'): void;
}>();

const expandedCat = ref<string | null>(null);

const semaphoreClasses = computed(() => {
  const s = props.dashboard.summary.semaphoreStatus;
  if (s === 'green') {
    return {
      card: 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white',
      badge: 'bg-white/20 text-white',
      label: 'Holgado este mes',
    };
  }
  if (s === 'yellow') {
    return {
      card: 'bg-gradient-to-br from-amber-500 to-orange-500 text-slate-950',
      badge: 'bg-slate-950/15 text-slate-950',
      label: 'Margen apretado',
    };
  }
  return {
    card: 'bg-gradient-to-br from-rose-600 to-red-700 text-white',
    badge: 'bg-white/20 text-white',
    label: 'Alerta: superaste ingresos',
  };
});

const maxHistoryVal = computed(() => {
  let max = 1_000_000;
  for (const pt of props.dashboard.history) {
    const out = pt.baseExpenseCop + pt.variableExpenseCop;
    if (pt.incomeCop > max) max = pt.incomeCop;
    if (out > max) max = out;
  }
  return max;
});

function barHeight(val: number): string {
  return `${Math.max(val > 0 ? 4 : 0, Math.round((val / maxHistoryVal.value) * 100))}%`;
}

function toggleExpand(id: string) {
  expandedCat.value = expandedCat.value === id ? null : id;
}

const leakAlertsCount = computed(() =>
  props.dashboard.leaks.filter((l) => l.alertLevel === 'over' || l.alertLevel === 'warning').length
);
</script>

<template>
  <div class="space-y-5">
    <!-- Semáforo del Mes Actual -->
    <section :class="semaphoreClasses.card" class="rounded-2xl p-5 shadow-lg">
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wide opacity-85">
            Plata libre real hoy · {{ formatPeriodLabel(props.dashboard.periodYm) }}
          </p>
          <p class="text-3xl sm:text-4xl font-extrabold tabular-nums mt-1">
            {{ formatCop(props.dashboard.summary.freeMoneyCop) }}
          </p>
        </div>
        <span :class="semaphoreClasses.badge" class="px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap">
          {{ semaphoreClasses.label }}
        </span>
      </div>

      <p class="text-xs opacity-90 mt-2">
        Ya descuenta los gastos base pendientes del mes para que no te gastes plata comprometida.
      </p>

      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mt-4">
        <div class="bg-black/15 rounded-xl p-2.5">
          <div class="text-[11px] opacity-80">Ingresos</div>
          <div class="text-sm font-bold tabular-nums">{{ formatCop(props.dashboard.summary.incomeCop) }}</div>
        </div>
        <div class="bg-black/15 rounded-xl p-2.5">
          <div class="text-[11px] opacity-80">Base pagados</div>
          <div class="text-sm font-bold tabular-nums">{{ formatCop(props.dashboard.summary.basePaidCop) }}</div>
        </div>
        <button
          type="button"
          @click="emit('go-checklist')"
          class="bg-black/20 hover:bg-black/30 transition rounded-xl p-2.5 text-left"
        >
          <div class="text-[11px] opacity-90 underline decoration-dotted">Base pendientes →</div>
          <div class="text-sm font-bold tabular-nums">{{ formatCop(props.dashboard.summary.basePendingCop) }}</div>
        </button>
        <div class="bg-black/15 rounded-xl p-2.5">
          <div class="text-[11px] opacity-80">Variables / hormiga</div>
          <div class="text-sm font-bold tabular-nums">{{ formatCop(props.dashboard.summary.variableCop) }}</div>
        </div>
        <div class="bg-black/15 rounded-xl p-2.5 col-span-2 sm:col-span-1">
          <div class="text-[11px] opacity-80">Ahorro apartado</div>
          <div class="text-sm font-bold tabular-nums">{{ formatCop(props.dashboard.summary.savingsNetCop) }}</div>
        </div>
      </div>
    </section>

    <!-- Progreso 5 Años (Chía 2031 + Fondo de Emergencia) -->
    <section class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Home class="w-4 h-4" />
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">Meta Casa Chía Sin Deudas (2031)</h3>
              <p class="text-[11px] text-slate-500">
                Meta: {{ formatCop(props.dashboard.goals.chiaTargetCop) }}
              </p>
            </div>
          </div>
          <span class="text-sm font-extrabold text-emerald-600 tabular-nums">
            {{ props.dashboard.goals.chiaProgressPct }}%
          </span>
        </div>

        <div class="h-3 bg-slate-100 rounded-full overflow-hidden">
          <div
            class="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all duration-300"
            :style="{ width: `${Math.min(100, props.dashboard.goals.chiaProgressPct)}%` }"
          />
        </div>

        <div class="grid grid-cols-3 gap-2 text-xs">
          <div class="bg-slate-50 rounded-lg p-2">
            <div class="text-[10px] text-slate-500">Ahorro líquido</div>
            <div class="font-bold tabular-nums text-slate-800">{{ formatCop(props.dashboard.goals.liquidSavingsCop) }}</div>
          </div>
          <div class="bg-slate-50 rounded-lg p-2">
            <div class="text-[10px] text-slate-500">Apto San Carlos</div>
            <div class="font-bold tabular-nums text-slate-800">{{ formatCop(props.dashboard.goals.propertyEquityCop) }}</div>
          </div>
          <div class="bg-emerald-50 rounded-lg p-2">
            <div class="text-[10px] text-emerald-700">Falta por juntar</div>
            <div class="font-bold tabular-nums text-emerald-800">{{ formatCop(props.dashboard.goals.chiaRemainingCop) }}</div>
          </div>
        </div>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
              <ShieldCheck class="w-4 h-4" />
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">Fondo de Emergencia Familiar</h3>
              <p class="text-[11px] text-slate-500">
                Meta antes del 2.º bebé: {{ formatCop(props.dashboard.goals.emergencyTargetCop) }}
              </p>
            </div>
          </div>
          <span class="text-sm font-extrabold text-sky-600 tabular-nums">
            {{ props.dashboard.goals.emergencyProgressPct }}%
          </span>
        </div>

        <div class="h-3 bg-slate-100 rounded-full overflow-hidden">
          <div
            class="h-full bg-gradient-to-r from-sky-500 to-indigo-500 rounded-full transition-all duration-300"
            :style="{ width: `${Math.min(100, props.dashboard.goals.emergencyProgressPct)}%` }"
          />
        </div>

        <div class="flex items-center justify-between text-xs pt-1">
          <span class="text-slate-600">
            Saldo actual: <strong class="tabular-nums text-slate-900">{{ formatCop(props.dashboard.goals.emergencyPocketCop) }}</strong>
          </span>
          <button
            type="button"
            @click="emit('go-savings')"
            class="text-sky-600 hover:text-sky-700 font-semibold"
          >
            Ver bolsillos →
          </button>
        </div>
      </div>
    </section>

    <!-- Detector de Fugas y Topes vs Mes Anterior -->
    <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-base font-bold text-slate-900">Detector de Fugas y Topes</h3>
          <p class="text-xs text-slate-500">
            Comparado contra {{ formatPeriodLabel(props.dashboard.prevPeriodYm) }}. Toca una categoría para ver subcategorías.
          </p>
        </div>
        <span
          v-if="leakAlertsCount > 0"
          class="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200"
        >
          <AlertTriangle class="w-3.5 h-3.5" /> {{ leakAlertsCount }} alerta{{ leakAlertsCount === 1 ? '' : 's' }}
        </span>
      </div>

      <div class="space-y-2.5">
        <div
          v-for="cat in props.dashboard.leaks"
          :key="cat.id"
          class="border rounded-xl p-3 transition"
          :class="
            cat.alertLevel === 'over'
              ? 'border-rose-200 bg-rose-50/40'
              : cat.alertLevel === 'warning'
                ? 'border-amber-200 bg-amber-50/40'
                : 'border-slate-100 bg-slate-50/40'
          "
        >
          <button type="button" @click="toggleExpand(cat.id)" class="w-full text-left space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ backgroundColor: cat.color }" />
                  <span class="text-sm font-bold text-slate-900 truncate">{{ cat.name }}</span>
                  <span
                    class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600"
                  >
                    {{ cat.kind === 'base_expense' ? 'Base' : 'Variable' }}
                  </span>
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <div class="text-right">
                  <div class="text-sm font-bold tabular-nums text-slate-900">
                    {{ formatCop(cat.spentCop) }}
                    <span v-if="cat.budgetCop" class="text-xs font-normal text-slate-500">
                      / {{ formatCop(cat.budgetCop) }}
                    </span>
                  </div>
                  <div
                    v-if="cat.deltaVsPrevCop !== 0"
                    class="inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums"
                    :class="cat.deltaVsPrevCop > 0 ? 'text-rose-600' : 'text-emerald-600'"
                  >
                    <ArrowUpRight v-if="cat.deltaVsPrevCop > 0" class="w-3 h-3" />
                    <ArrowDownRight v-else class="w-3 h-3" />
                    {{ cat.deltaVsPrevCop > 0 ? '+' : '' }}{{ formatCop(cat.deltaVsPrevCop) }} vs mes ant.
                  </div>
                </div>
                <ChevronUp v-if="expandedCat === cat.id" class="w-4 h-4 text-slate-400" />
                <ChevronDown v-else class="w-4 h-4 text-slate-400" />
              </div>
            </div>

            <div v-if="cat.budgetCop" class="space-y-1">
              <div class="h-2 bg-white rounded-full overflow-hidden border border-slate-200/70">
                <div
                  class="h-full rounded-full transition-all"
                  :class="
                    cat.alertLevel === 'over'
                      ? 'bg-rose-500'
                      : cat.alertLevel === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  "
                  :style="{ width: `${Math.min(100, cat.budgetPct ?? 0)}%` }"
                />
              </div>
              <div class="flex justify-between text-[10px] text-slate-500">
                <span>
                  <template v-if="cat.pendingCop > 0">
                    Incluye {{ formatCop(cat.pendingCop) }} pendiente(s)
                  </template>
                  <template v-else>Ejecución del tope mensual</template>
                </span>
                <span class="font-bold tabular-nums">{{ cat.budgetPct }}%</span>
              </div>
            </div>
          </button>

          <div v-if="expandedCat === cat.id && cat.subcategories.length > 0" class="mt-3 pt-2.5 border-t border-slate-200/70 space-y-1.5">
            <div
              v-for="sub in cat.subcategories"
              :key="sub.id"
              class="flex items-center justify-between text-xs px-1"
            >
              <span class="text-slate-700">{{ sub.name }}</span>
              <span class="tabular-nums font-semibold" :class="sub.alertLevel === 'over' ? 'text-rose-600' : 'text-slate-800'">
                {{ formatCop(sub.spentCop) }}
                <span v-if="sub.budgetCop" class="text-[10px] font-normal text-slate-400">
                  / {{ formatCop(sub.budgetCop) }}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Evolución Últimos 12 Meses -->
    <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <div class="flex items-center gap-2">
          <TrendingUp class="w-4 h-4 text-emerald-600" />
          <h3 class="text-base font-bold text-slate-900">Evolución de los últimos 12 meses</h3>
        </div>
        <div class="flex items-center gap-3 text-[11px] text-slate-500">
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Ingresos</span>
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-blue-500" /> Gastos</span>
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-xs bg-teal-600" /> Ahorro</span>
        </div>
      </div>

      <div class="overflow-x-auto pb-1">
        <div class="grid grid-cols-12 gap-1.5 min-w-[520px] h-36 items-end pt-2 border-b border-slate-200">
          <div
            v-for="pt in props.dashboard.history"
            :key="pt.periodYm"
            class="flex flex-col items-center h-full justify-end gap-1"
            :title="`${pt.label}: Ingresos ${formatCop(pt.incomeCop)} | Gastos ${formatCop(pt.baseExpenseCop + pt.variableExpenseCop)} | Ahorro ${formatCop(pt.savingsNetCop)}`"
          >
            <div class="w-full flex items-end justify-center gap-0.5 flex-1">
              <div class="w-2 bg-emerald-500 rounded-t-xs transition-all" :style="{ height: barHeight(pt.incomeCop) }" />
              <div class="w-2 bg-blue-500 rounded-t-xs transition-all" :style="{ height: barHeight(pt.baseExpenseCop + pt.variableExpenseCop) }" />
              <div class="w-2 bg-teal-600 rounded-t-xs transition-all" :style="{ height: barHeight(Math.max(0, pt.savingsNetCop)) }" />
            </div>
            <span class="text-[10px] text-slate-500 whitespace-nowrap">{{ pt.label }}</span>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
