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
  { value: 'variable_expense', label: 'Variable', activeClass: 'bg-[#FF692D] text-white shadow-xs' },
  { value: 'base_expense', label: 'Gasto Base', activeClass: 'bg-[#191C1F] text-white shadow-xs' },
  { value: 'income', label: 'Ingreso', activeClass: 'bg-emerald-600 text-white shadow-xs' },
  { value: 'savings', label: 'Ahorro', activeClass: 'bg-teal-600 text-white shadow-xs' },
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
  <div
    v-if="props.open"
    @click.self="emit('close')"
    class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#191C1F]/45 backdrop-blur-xs p-0 sm:p-4"
  >
    <div class="w-full sm:max-w-[500px] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-[#E6E8EC] max-h-[92vh] overflow-y-auto">
      <div class="sticky top-0 bg-white border-b border-[#EFEFF2] px-6 py-4 flex items-center justify-between rounded-t-3xl sm:rounded-t-2xl">
        <div>
          <h2 class="text-base font-bold text-[#191C1F]">
            {{ props.editing ? 'Editar movimiento' : 'Agregar movimiento' }}
          </h2>
          <p class="text-xs text-[#727A85]">Registro rápido en pesos colombianos</p>
        </div>
        <button type="button" @click="emit('close')" class="p-2 -mr-2 text-[#727A85] hover:text-[#191C1F] rounded-lg hover:bg-[#F6F7F9]">
          <X class="w-5 h-5" />
        </button>
      </div>

      <form @submit.prevent="submit" class="p-6 space-y-5">
        <!-- Segmented Kind Switch -->
        <div class="grid grid-cols-4 gap-1 bg-[#F3F4F6] p-1 rounded-xl">
          <button
            v-for="opt in kindOptions"
            :key="opt.value"
            type="button"
            @click="kind = opt.value"
            class="py-2 rounded-lg text-xs font-semibold transition"
            :class="kind === opt.value ? opt.activeClass : 'text-[#5A626E] hover:text-[#191C1F]'"
          >
            {{ opt.label }}
          </button>
        </div>

        <!-- Amount -->
        <div>
          <label class="block text-xs font-semibold text-[#606770] mb-1.5">Monto (COP)</label>
          <div class="relative">
            <span class="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-[#9AA2AE]">$</span>
            <input
              type="text"
              inputmode="numeric"
              :value="amountText"
              @input="onAmountInput"
              placeholder="0"
              autofocus
              class="w-full pl-10 pr-4 py-3.5 text-3xl font-extrabold tabular-nums text-[#191C1F] bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#FF692D]/30 focus:border-[#FF692D]"
            />
          </div>
        </div>

        <!-- Savings Pocket -->
        <div v-if="kind === 'savings'" class="space-y-2.5 bg-teal-50/60 border border-teal-200/70 rounded-xl p-3.5">
          <div class="flex gap-2">
            <button
              type="button"
              @click="pocketDirection = 1"
              class="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold border transition"
              :class="pocketDirection === 1 ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-600 border-[#E2E5EA]'"
            >
              <ArrowUpCircle class="w-4 h-4" /> Abonar (+)
            </button>
            <button
              type="button"
              @click="pocketDirection = -1"
              class="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold border transition"
              :class="pocketDirection === -1 ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-[#E2E5EA]'"
            >
              <ArrowDownCircle class="w-4 h-4" /> Retirar (-)
            </button>
          </div>
          <select
            v-model="pocketId"
            class="w-full bg-white border border-[#E2E5EA] rounded-lg px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
          >
            <option v-for="p in activePockets" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </div>

        <!-- Category Chips -->
        <div>
          <label class="block text-xs font-semibold text-[#606770] mb-2">Categoría</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="cat in availableCategories"
              :key="cat.id"
              type="button"
              @click="categoryId = cat.id"
              class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-all duration-150 active:scale-95 inline-flex items-center gap-1.5"
              :class="
                categoryId === cat.id
                  ? 'bg-[#191C1F] text-white border-[#191C1F] shadow-xs'
                  : 'bg-white text-[#4A525D] border-[#E2E5EA] hover:border-[#9AA2AE] hover:bg-[#F8F9FB] hover:text-[#191C1F]'
              "
            >
              <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: cat.color }" />
              {{ cat.name }}
            </button>
          </div>
        </div>

        <!-- Subcategory Chips -->
        <div v-if="availableSubcategories.length > 0">
          <label class="block text-xs font-semibold text-[#606770] mb-2">Subcategoría</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="sub in availableSubcategories"
              :key="sub.id"
              type="button"
              @click="subcategoryId = sub.id"
              class="px-2.5 py-1 rounded-full text-xs font-medium border transition-all duration-150 active:scale-95"
              :class="
                subcategoryId === sub.id
                  ? 'bg-[#FFF1EB] text-[#D94E18] border-[#FF692D]'
                  : 'bg-[#F8F9FB] text-[#5A626E] border-[#E6E8EC] hover:border-[#FFC5AD] hover:bg-[#FFF9F6] hover:text-[#191C1F]'
              "
            >
              {{ sub.name }}
            </button>
          </div>
        </div>

        <!-- Date & Payment Method -->
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-[#606770] mb-1">Fecha</label>
            <input
              type="date"
              v-model="txDate"
              class="w-full bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl px-3 py-2 text-sm focus:outline-none focus:bg-white focus:border-[#FF692D]"
            />
          </div>
          <div>
            <label class="block text-xs font-semibold text-[#606770] mb-1">Medio de pago</label>
            <select
              v-model="paymentMethod"
              class="w-full bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl px-3 py-2 text-sm focus:outline-none focus:bg-white focus:border-[#FF692D]"
            >
              <option v-for="m in PAYMENT_METHODS" :key="m" :value="m">{{ m }}</option>
            </select>
          </div>
        </div>

        <!-- Description -->
        <div>
          <label class="block text-xs font-semibold text-[#606770] mb-1">Nota (opcional)</label>
          <input
            type="text"
            v-model="description"
            placeholder="Ej: Mercado quincena, domicilio, recibo Enel..."
            maxlength="300"
            class="w-full bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:bg-white focus:border-[#FF692D]"
          />
        </div>

        <p v-if="formError" class="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
          {{ formError }}
        </p>

        <div class="pt-1 pb-safe">
          <button
            type="submit"
            :disabled="props.busy"
            class="mf-btn-primary w-full py-3.5 rounded-xl font-bold text-sm disabled:opacity-50"
          >
            {{ props.busy ? 'Guardando...' : props.editing ? 'Guardar cambios' : 'Guardar movimiento' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
