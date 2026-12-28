<script setup lang="ts">
import { computed, ref } from 'vue';
import { CheckCircle2, Clock, RotateCcw, SkipForward, X } from 'lucide-vue-next';
import { currentBogotaDate, formatCop, formatPeriodLabel } from '@shared/finance';
import { PAYMENT_METHODS, type ChecklistItem } from '@shared/types';
import { formatCopInput, parseCopInput } from '../lib/api';

const props = defineProps<{
  periodYm: string;
  checklist: ChecklistItem[];
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'pay', id: string, payload: { amount_cop: number; tx_date: string; payment_method: string; description: string }): void;
  (e: 'reopen', id: string): void;
  (e: 'skip', id: string): void;
}>();

const pendingItems = computed(() => props.checklist.filter((i) => i.status === 'pending'));
const paidItems = computed(() => props.checklist.filter((i) => i.status === 'paid'));
const skippedItems = computed(() => props.checklist.filter((i) => i.status === 'skipped'));

const pendingTotal = computed(() => pendingItems.value.reduce((acc, i) => acc + i.expected_amount_cop, 0));
const paidTotal = computed(() => paidItems.value.reduce((acc, i) => acc + (i.paid_amount_cop ?? i.expected_amount_cop), 0));

const payingItem = ref<ChecklistItem | null>(null);
const amountText = ref('');
const payDate = ref(currentBogotaDate());
const payMethod = ref('Banco');
const payNote = ref('');

function openPayModal(item: ChecklistItem) {
  payingItem.value = item;
  amountText.value = formatCopInput(String(item.expected_amount_cop));
  const today = currentBogotaDate();
  payDate.value = today.startsWith(props.periodYm) ? today : `${props.periodYm}-${String(item.due_day ?? 1).padStart(2, '0')}`;
  payMethod.value = 'Banco';
  payNote.value = item.title ?? '';
}

function confirmPay() {
  if (!payingItem.value) return;
  const amount = parseCopInput(amountText.value);
  if (amount <= 0) return;
  emit('pay', payingItem.value.id, {
    amount_cop: amount,
    tx_date: payDate.value,
    payment_method: payMethod.value,
    description: payNote.value.trim(),
  });
  payingItem.value = null;
}
</script>

<template>
  <div class="space-y-4">
    <!-- Summary Header -->
    <div class="grid grid-cols-2 gap-3">
      <div class="bg-amber-50 border border-amber-200 rounded-2xl p-4">
        <div class="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
          <Clock class="w-4 h-4" /> Por pagar ({{ pendingItems.length }})
        </div>
        <div class="text-2xl font-extrabold tabular-nums text-amber-950 mt-1">{{ formatCop(pendingTotal) }}</div>
      </div>
      <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
        <div class="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
          <CheckCircle2 class="w-4 h-4" /> Pagados ({{ paidItems.length }})
        </div>
        <div class="text-2xl font-extrabold tabular-nums text-emerald-950 mt-1">{{ formatCop(paidTotal) }}</div>
      </div>
    </div>

    <!-- Pending List -->
    <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2.5">
      <div class="flex items-center justify-between">
        <h3 class="text-base font-bold text-slate-900">
          Gastos Base Pendientes · {{ formatPeriodLabel(props.periodYm) }}
        </h3>
      </div>

      <p v-if="pendingItems.length === 0" class="text-sm text-emerald-700 bg-emerald-50 rounded-xl p-4 text-center font-medium">
        Todos los gastos fijos de este mes están al día.
      </p>

      <div
        v-for="item in pendingItems"
        :key="item.id"
        class="flex flex-wrap items-center justify-between gap-3 border border-slate-100 rounded-xl p-3 bg-slate-50/60"
      >
        <div class="min-w-0">
          <div class="text-sm font-bold text-slate-900">{{ item.title }}</div>
          <div class="text-xs text-slate-500">
            Día sugerido {{ item.due_day }} · Estimado <strong class="tabular-nums text-slate-700">{{ formatCop(item.expected_amount_cop) }}</strong>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            :disabled="props.busy"
            @click="emit('skip', item.id)"
            title="Omitir este mes"
            class="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-800 text-xs font-medium"
          >
            <SkipForward class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            :disabled="props.busy"
            @click="openPayModal(item)"
            class="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
          >
            Marcar Pagado
          </button>
        </div>
      </div>
    </section>

    <!-- Paid List -->
    <section v-if="paidItems.length > 0" class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2.5">
      <h3 class="text-sm font-bold text-slate-700">Ya pagados este mes</h3>
      <div
        v-for="item in paidItems"
        :key="item.id"
        class="flex items-center justify-between gap-3 border border-emerald-100 bg-emerald-50/40 rounded-xl p-3"
      >
        <div>
          <div class="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{{ item.title }}</span>
          </div>
          <div class="text-xs text-slate-500">
            {{ item.paid_date }} · Registró {{ item.paid_by_name }}
          </div>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-sm font-bold tabular-nums text-emerald-800">
            {{ formatCop(item.paid_amount_cop ?? item.expected_amount_cop) }}
          </span>
          <button
            type="button"
            :disabled="props.busy"
            @click="emit('reopen', item.id)"
            title="Volver a pendiente"
            class="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-600"
          >
            <RotateCcw class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>

    <!-- Skipped List -->
    <section v-if="skippedItems.length > 0" class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2">
      <h3 class="text-xs font-bold uppercase text-slate-500">Omitidos este mes</h3>
      <div
        v-for="item in skippedItems"
        :key="item.id"
        class="flex items-center justify-between gap-2 text-sm text-slate-500 py-1"
      >
        <span>{{ item.title }}</span>
        <button
          type="button"
          :disabled="props.busy"
          @click="emit('reopen', item.id)"
          class="text-xs font-semibold text-sky-600 hover:underline"
        >
          Reactivar
        </button>
      </div>
    </section>

    <!-- Pay Modal -->
    <div v-if="payingItem" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4">
      <div class="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-bold text-slate-900">Pagar: {{ payingItem.title }}</h3>
          <button type="button" @click="payingItem = null" class="p-1 text-slate-400 hover:text-slate-700">
            <X class="w-5 h-5" />
          </button>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Valor real del recibo (COP)</label>
          <input
            type="text"
            inputmode="numeric"
            :value="amountText"
            @input="amountText = formatCopInput(($event.target as HTMLInputElement).value)"
            class="w-full px-3 py-3 text-2xl font-bold tabular-nums bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Fecha</label>
            <input type="date" v-model="payDate" class="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Medio</label>
            <select v-model="payMethod" class="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl">
              <option v-for="m in PAYMENT_METHODS" :key="m" :value="m">{{ m }}</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Nota</label>
          <input type="text" v-model="payNote" class="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
        </div>
        <button
          type="button"
          :disabled="props.busy"
          @click="confirmPay"
          class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm"
        >
          Confirmar pago y registrar
        </button>
      </div>
    </div>
  </div>
</template>
