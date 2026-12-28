<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { X, ArrowDownCircle, ArrowUpCircle } from 'lucide-vue-next';
import { currentBogotaDate } from '@shared/finance';
import { PAYMENT_METHODS, type Category, type EntryKind, type SavingsPocket, type Subcategory, type TransactionRecord } from '@shared/types';
import { formatCopInput, parseCopInput } from '../lib/api';

const props = defineProps<{
  open: boolean;
  periodYm: string;
  categories: Category[];
  subcategories: Subcategory[];
  pockets: SavingsPocket[];
  editing?: TransactionRecord | null;
  initialKind?: EntryKind;
  initialPocketId?: string | null;
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'save', payload: {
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
  }): void;
}>();

const kind = ref<EntryKind>('variable_expense');
const amountText = ref('');
const categoryId = ref('');
const subcategoryId = ref('');
const pocketId = ref('');
const pocketDirection = ref<1 | -1>(1);
const txDate = ref(currentBogotaDate());
const description = ref('');
const paymentMethod = ref('Banco');
const formError = ref('');

const kindOptions: Array<{ value: EntryKind; label: string; activeClass: string }> = [
  { value: 'variable_expense', label: 'Variable', activeClass: 'bg-amber-500 text-slate-950' },
  { value: 'base_expense', label: 'Base', activeClass: 'bg-blue-600 text-white' },
  { value: 'income', label: 'Ingreso', activeClass: 'bg-emerald-600 text-white' },
  { value: 'savings', label: 'Ahorro', activeClass: 'bg-teal-600 text-white' },
];

const availableCategories = computed(() =>
  props.categories.filter((c) => c.kind === kind.value && c.is_archived === 0)
);

const availableSubcategories = computed(() =>
  props.subcategories.filter((s) => s.category_id === categoryId.value && s.is_archived === 0)
);

const activePockets = computed(() =>
  props.pockets.filter((p) => p.is_archived === 0)
);

function syncDefaultCategory() {
  if (!availableCategories.value.some((c) => c.id === categoryId.value)) {
    categoryId.value = availableCategories.value[0]?.id ?? '';
  }
  if (!availableSubcategories.value.some((s) => s.id === subcategoryId.value)) {
    subcategoryId.value = availableSubcategories.value[0]?.id ?? '';
  }
}

function defaultDateForPeriod(): string {
  const today = currentBogotaDate();
  return today.startsWith(props.periodYm) ? today : `${props.periodYm}-01`;
}

watch(
  () => [props.open, props.editing, props.initialKind, props.initialPocketId] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    formError.value = '';
    if (props.editing) {
      kind.value = props.editing.kind;
      amountText.value = formatCopInput(String(props.editing.amount_cop));
      categoryId.value = props.editing.category_id;
      subcategoryId.value = props.editing.subcategory_id ?? '';
      pocketId.value = props.editing.pocket_id ?? '';
      pocketDirection.value = props.editing.pocket_direction;
      txDate.value = props.editing.tx_date;
      description.value = props.editing.description;
      paymentMethod.value = props.editing.payment_method ?? 'Banco';
    } else {
      kind.value = props.initialKind ?? 'variable_expense';
      amountText.value = '';
      txDate.value = defaultDateForPeriod();
      description.value = '';
      paymentMethod.value = 'Banco';
      pocketDirection.value = 1;
      pocketId.value = props.initialPocketId ?? activePockets.value.find((p) => p.is_property_equity === 0)?.id ?? '';
      categoryId.value = '';
      subcategoryId.value = '';
      syncDefaultCategory();
    }
  },
  { immediate: true }
);

watch(kind, () => {
  if (!props.editing) {
    syncDefaultCategory();
    if (kind.value === 'savings' && !pocketId.value) {
      pocketId.value = activePockets.value.find((p) => p.is_property_equity === 0)?.id ?? '';
    }
  }
});

watch(categoryId, () => {
  if (!availableSubcategories.value.some((s) => s.id === subcategoryId.value)) {
    subcategoryId.value = availableSubcategories.value[0]?.id ?? '';
  }
});

function onAmountInput(ev: Event) {
  const input = ev.target as HTMLInputElement;
  amountText.value = formatCopInput(input.value);
}

function submit() {
  const amount = parseCopInput(amountText.value);
  if (amount <= 0) {
    formError.value = 'Escribe un monto mayor a $ 0.';
    return;
  }
  if (!categoryId.value) {
    formError.value = 'Selecciona una categoría.';
    return;
  }
  if (kind.value === 'savings' && !pocketId.value) {
    formError.value = 'Selecciona un bolsillo de ahorro.';
    return;
  }
  formError.value = '';
  emit('save', {
    id: props.editing?.id,
    tx_date: txDate.value,
    kind: kind.value,
    category_id: categoryId.value,
    subcategory_id: subcategoryId.value || null,
    pocket_id: kind.value === 'savings' ? pocketId.value : null,
    pocket_direction: kind.value === 'savings' ? pocketDirection.value : 1,
    amount_cop: amount,
    description: description.value.trim(),
    payment_method: paymentMethod.value || null,
  });
}
</script>

<template>
  <div v-if="props.open" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4">
    <div class="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92vh] overflow-y-auto">
      <div class="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between rounded-t-3xl sm:rounded-t-2xl">
        <h2 class="text-lg font-bold text-slate-900">
          {{ props.editing ? 'Editar movimiento' : 'Registrar en 5 segundos' }}
        </h2>
        <button type="button" @click="emit('close')" class="p-2 -mr-2 text-slate-400 hover:text-slate-700 rounded-lg">
          <X class="w-5 h-5" />
        </button>
      </div>

      <form @submit.prevent="submit" class="p-5 space-y-4">
        <!-- Segmented Kind Switch -->
        <div class="grid grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            v-for="opt in kindOptions"
            :key="opt.value"
            type="button"
            @click="kind = opt.value"
            class="py-2 rounded-lg text-xs font-semibold transition"
            :class="kind === opt.value ? opt.activeClass : 'text-slate-600 hover:bg-white/70'"
          >
            {{ opt.label }}
          </button>
        </div>

        <!-- Amount -->
        <div>
          <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Monto (pesos COP)</label>
          <div class="relative">
            <span class="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-slate-400">$</span>
            <input
              type="text"
              inputmode="numeric"
              :value="amountText"
              @input="onAmountInput"
              placeholder="0"
              autofocus
              class="w-full pl-10 pr-4 py-3 text-3xl font-bold tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        <!-- Savings Pocket -->
        <div v-if="kind === 'savings'" class="space-y-2 bg-teal-50/70 border border-teal-100 rounded-xl p-3">
          <div class="flex gap-2">
            <button
              type="button"
              @click="pocketDirection = 1"
              class="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold border transition"
              :class="pocketDirection === 1 ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-600 border-slate-200'"
            >
              <ArrowUpCircle class="w-4 h-4" /> Abonar (+)
            </button>
            <button
              type="button"
              @click="pocketDirection = -1"
              class="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold border transition"
              :class="pocketDirection === -1 ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-200'"
            >
              <ArrowDownCircle class="w-4 h-4" /> Retirar (-)
            </button>
          </div>
          <select
            v-model="pocketId"
            class="w-full bg-white border border-slate-200 rounded-lg px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option v-for="p in activePockets" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </div>

        <!-- Category Chips -->
        <div>
          <label class="block text-xs font-semibold text-slate-500 uppercase mb-1.5">Categoría</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="cat in availableCategories"
              :key="cat.id"
              type="button"
              @click="categoryId = cat.id"
              class="px-3 py-1.5 rounded-full text-xs font-semibold border transition"
              :class="
                categoryId === cat.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
              "
            >
              {{ cat.name }}
            </button>
          </div>
        </div>

        <!-- Subcategory Chips -->
        <div v-if="availableSubcategories.length > 0">
          <label class="block text-xs font-semibold text-slate-500 uppercase mb-1.5">Subcategoría</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="sub in availableSubcategories"
              :key="sub.id"
              type="button"
              @click="subcategoryId = sub.id"
              class="px-2.5 py-1 rounded-full text-xs font-medium border transition"
              :class="
                subcategoryId === sub.id
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
              "
            >
              {{ sub.name }}
            </button>
          </div>
        </div>

        <!-- Date & Payment Method -->
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Fecha</label>
            <input
              type="date"
              v-model="txDate"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Medio (opcional)</label>
            <select
              v-model="paymentMethod"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option v-for="m in PAYMENT_METHODS" :key="m" :value="m">{{ m }}</option>
            </select>
          </div>
        </div>

        <!-- Description -->
        <div>
          <label class="block text-xs font-semibold text-slate-500 uppercase mb-1">Nota (opcional)</label>
          <input
            type="text"
            v-model="description"
            placeholder="Ej: Almuerzo, mercado quincena, recibo..."
            maxlength="300"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <p v-if="formError" class="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {{ formError }}
        </p>

        <div class="pt-1 pb-safe">
          <button
            type="submit"
            :disabled="props.busy"
            class="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-sm transition disabled:opacity-50"
          >
            {{ props.busy ? 'Guardando...' : props.editing ? 'Guardar cambios' : 'Guardar movimiento' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
