<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  ChevronDown,
  Plus,
  Search,
  ShieldAlert,
  X,
} from 'lucide-vue-next';
import { currentBogotaDate } from '@shared/finance';
import { findSpellingDuplicates, smartMatchList } from '@shared/fuzzy';
import {
  PAYMENT_METHODS,
  type Category,
  type EntryKind,
  type SavingsPocket,
  type Subcategory,
  type TransactionRecord,
} from '@shared/types';
import { CATEGORY_COLOR_SWATCHES, formatCopInput, parseCopInput } from '../lib/api';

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
  onQuickCreateCategory?: (payload: {
    name: string;
    kind: EntryKind;
    color: string;
    monthly_budget_cop: number | null;
    force?: boolean;
  }) => Promise<Category | null>;
  onQuickCreateSubcategory?: (payload: {
    category_id: string;
    name: string;
    monthly_budget_cop: number | null;
    force?: boolean;
  }) => Promise<Subcategory | null>;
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

// Category combobox state (no chip walls — clean searchable dropdown!)
const catOpen = ref(false);
const catQuery = ref('');
const catHighlightIdx = ref(0);
const newCatColor = ref(CATEGORY_COLOR_SWATCHES[0]);
const catInputRef = ref<HTMLInputElement | null>(null);

// Subcategory combobox state
const subOpen = ref(false);
const subQuery = ref('');
const subHighlightIdx = ref(0);
const subInputRef = ref<HTMLInputElement | null>(null);

const quickCreating = ref(false);

const kindOptions: Array<{ value: EntryKind; label: string; activeClass: string }> = [
  { value: 'variable_expense', label: 'Variable', activeClass: 'bg-[#FF692D] text-white shadow-xs' },
  { value: 'base_expense', label: 'Gasto Base', activeClass: 'bg-[#191C1F] text-white shadow-xs' },
  { value: 'income', label: 'Ingreso', activeClass: 'bg-emerald-600 text-white shadow-xs' },
  { value: 'savings', label: 'Ahorro', activeClass: 'bg-teal-600 text-white shadow-xs' },
];

const kindLabel = computed(() => kindOptions.find((k) => k.value === kind.value)?.label ?? 'Gasto');

const availableCategories = computed(() =>
  props.categories.filter((c) => c.kind === kind.value && c.is_archived === 0)
);

const selectedCategory = computed(() =>
  availableCategories.value.find((c) => c.id === categoryId.value) ?? null
);

const availableSubcategories = computed(() =>
  props.subcategories.filter((s) => s.category_id === categoryId.value && s.is_archived === 0)
);

const selectedSubcategory = computed(() =>
  availableSubcategories.value.find((s) => s.id === subcategoryId.value) ?? null
);

const activePockets = computed(() => props.pockets.filter((p) => p.is_archived === 0));

// Fuzzy Spanish matching for Category combobox
const catMatches = computed(() =>
  smartMatchList(catQuery.value, availableCategories.value, (c) => c.name)
);

const catTrimmed = computed(() => catQuery.value.trim());

const catDupCheck = computed(() =>
  findSpellingDuplicates(catTrimmed.value, availableCategories.value, (c) => c.name)
);

// Show footer action at the bottom of the Category dropdown when user searched >= 2 chars
const showCatCreateFooter = computed(() => catTrimmed.value.length >= 2 && Boolean(props.onQuickCreateCategory));

// Fuzzy Spanish matching for Subcategory combobox
const subMatches = computed(() =>
  smartMatchList(subQuery.value, availableSubcategories.value, (s) => s.name)
);

const subTrimmed = computed(() => subQuery.value.trim());

const subDupCheck = computed(() =>
  findSpellingDuplicates(subTrimmed.value, availableSubcategories.value, (s) => s.name)
);

const showSubCreateFooter = computed(
  () => subTrimmed.value.length >= 2 && Boolean(selectedCategory.value) && Boolean(props.onQuickCreateSubcategory)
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

function closeDropdowns() {
  catOpen.value = false;
  subOpen.value = false;
  catQuery.value = '';
  subQuery.value = '';
}

watch(
  () => [props.open, props.editing, props.initialKind, props.initialPocketId] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    formError.value = '';
    closeDropdowns();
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
  closeDropdowns();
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

watch(catQuery, () => {
  catHighlightIdx.value = 0;
});

watch(subQuery, () => {
  subHighlightIdx.value = 0;
});

function openCatDropdown() {
  subOpen.value = false;
  subQuery.value = '';
  catOpen.value = true;
  catHighlightIdx.value = 0;
  newCatColor.value =
    CATEGORY_COLOR_SWATCHES[availableCategories.value.length % CATEGORY_COLOR_SWATCHES.length];
}

function openSubDropdown() {
  catOpen.value = false;
  catQuery.value = '';
  subOpen.value = true;
  subHighlightIdx.value = 0;
}

function selectCategory(cat: Category) {
  categoryId.value = cat.id;
  catQuery.value = '';
  catOpen.value = false;
}

function selectSubcategory(sub: Subcategory | null) {
  subcategoryId.value = sub?.id ?? '';
  subQuery.value = '';
  subOpen.value = false;
}

function onCatKeydown(ev: KeyboardEvent) {
  if (!catOpen.value) {
    if (ev.key === 'ArrowDown' || ev.key === 'Enter') {
      ev.preventDefault();
      openCatDropdown();
    }
    return;
  }
  if (ev.key === 'Escape') {
    ev.preventDefault();
    catOpen.value = false;
    catQuery.value = '';
  } else if (ev.key === 'ArrowDown') {
    ev.preventDefault();
    if (catMatches.value.length > 0) {
      catHighlightIdx.value = (catHighlightIdx.value + 1) % catMatches.value.length;
    }
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault();
    if (catMatches.value.length > 0) {
      catHighlightIdx.value = (catHighlightIdx.value - 1 + catMatches.value.length) % catMatches.value.length;
    }
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    if (catMatches.value[catHighlightIdx.value]) {
      selectCategory(catMatches.value[catHighlightIdx.value].item);
    } else if (showCatCreateFooter.value && !catDupCheck.value.strict && catDupCheck.value.similar.length === 0) {
      void createCategoryFromSearch(false);
    }
  }
}

function onSubKeydown(ev: KeyboardEvent) {
  if (!subOpen.value) {
    if (ev.key === 'ArrowDown' || ev.key === 'Enter') {
      ev.preventDefault();
      openSubDropdown();
    }
    return;
  }
  if (ev.key === 'Escape') {
    ev.preventDefault();
    subOpen.value = false;
    subQuery.value = '';
  } else if (ev.key === 'ArrowDown') {
    ev.preventDefault();
    if (subMatches.value.length > 0) {
      subHighlightIdx.value = (subHighlightIdx.value + 1) % subMatches.value.length;
    }
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault();
    if (subMatches.value.length > 0) {
      subHighlightIdx.value = (subHighlightIdx.value - 1 + subMatches.value.length) % subMatches.value.length;
    }
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    if (subMatches.value[subHighlightIdx.value]) {
      selectSubcategory(subMatches.value[subHighlightIdx.value].item);
    } else if (showSubCreateFooter.value && !subDupCheck.value.strict && subDupCheck.value.similar.length === 0) {
      void createSubcategoryFromSearch(false);
    }
  }
}

async function createCategoryFromSearch(force = false) {
  const name = catTrimmed.value;
  if (name.length < 2 || !props.onQuickCreateCategory || quickCreating.value) return;
  if (!force && catDupCheck.value.strict) {
    selectCategory(catDupCheck.value.strict.item);
    return;
  }
  quickCreating.value = true;
  try {
    const created = await props.onQuickCreateCategory({
      name,
      kind: kind.value,
      color: newCatColor.value,
      monthly_budget_cop: null,
      force,
    });
    if (created) {
      categoryId.value = created.id;
      subcategoryId.value = '';
      catQuery.value = '';
      catOpen.value = false;
      await nextTick();
      subInputRef.value?.focus();
    }
  } finally {
    quickCreating.value = false;
  }
}

async function createSubcategoryFromSearch(force = false) {
  const name = subTrimmed.value;
  if (name.length < 2 || !categoryId.value || !props.onQuickCreateSubcategory || quickCreating.value) return;
  if (!force && subDupCheck.value.strict) {
    selectSubcategory(subDupCheck.value.strict.item);
    return;
  }
  quickCreating.value = true;
  try {
    const created = await props.onQuickCreateSubcategory({
      category_id: categoryId.value,
      name,
      monthly_budget_cop: null,
      force,
    });
    if (created) {
      subcategoryId.value = created.id;
      subQuery.value = '';
      subOpen.value = false;
    }
  } finally {
    quickCreating.value = false;
  }
}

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
    <div
      class="w-full sm:max-w-[500px] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-[#E6E8EC] max-h-[92vh] overflow-y-auto"
      @click="catOpen = false; subOpen = false"
    >
      <div class="sticky top-0 z-20 bg-white border-b border-[#EFEFF2] px-6 py-4 flex items-center justify-between rounded-t-3xl sm:rounded-t-2xl">
        <div>
          <h2 class="text-base font-bold text-[#191C1F]">
            {{ props.editing ? 'Editar movimiento' : 'Agregar movimiento' }}
          </h2>
          <p class="text-xs text-[#727A85]">Registro rápido en pesos colombianos</p>
        </div>
        <button type="button" @click="emit('close')" class="p-2 -mr-2 text-[#727A85] hover:text-[#191C1F] rounded-lg hover:bg-[#F6F7F9] transition">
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

        <!-- Smart Searchable Category Combobox (NO chip wall) -->
        <div class="relative" @click.stop>
          <label class="block text-xs font-semibold text-[#606770] mb-1.5">Categoría</label>
          <div
            class="relative flex items-center bg-[#F8F9FB] border rounded-xl transition-all"
            :class="catOpen ? 'bg-white border-[#FF692D] ring-2 ring-[#FF692D]/15' : 'border-[#E2E5EA] hover:border-[#C5CCD6]'"
          >
            <span
              v-if="selectedCategory && !catOpen"
              class="w-2.5 h-2.5 rounded-full ml-3.5 shrink-0"
              :style="{ backgroundColor: selectedCategory.color }"
            />
            <Search v-else class="w-4 h-4 text-[#9AA2AE] ml-3.5 shrink-0" />

            <input
              ref="catInputRef"
              type="text"
              :value="catOpen ? catQuery : (selectedCategory?.name ?? '')"
              @focus="openCatDropdown()"
              @input="catQuery = ($event.target as HTMLInputElement).value; catOpen = true"
              @keydown="onCatKeydown"
              :placeholder="selectedCategory ? `Buscar otra... (actual: ${selectedCategory.name})` : 'Buscar o agregar categoría...'"
              class="w-full px-3 py-2.5 text-sm font-semibold text-[#191C1F] placeholder:font-normal placeholder:text-[#8A929E] bg-transparent focus:outline-none"
            />

            <button
              v-if="catOpen && catQuery"
              type="button"
              @click="catQuery = ''; catInputRef?.focus()"
              class="p-1.5 text-[#9AA2AE] hover:text-[#191C1F] mr-1 rounded-md"
              aria-label="Limpiar búsqueda"
            >
              <X class="w-4 h-4" />
            </button>
            <button
              type="button"
              @click="catOpen ? (catOpen = false, catQuery = '') : (openCatDropdown(), catInputRef?.focus())"
              class="p-2 text-[#8A929E] hover:text-[#191C1F] mr-1 rounded-md"
              aria-label="Desplegar categorías"
            >
              <ChevronDown class="w-4 h-4 transition-transform duration-150" :class="catOpen ? 'rotate-180 text-[#FF692D]' : ''" />
            </button>
          </div>

          <!-- Category Dropdown Panel -->
          <div
            v-if="catOpen"
            class="absolute left-0 right-0 mt-1.5 z-30 bg-white border border-[#E2E5EA] rounded-2xl shadow-[0_14px_34px_-8px_rgba(16,24,40,0.18)] overflow-hidden"
          >
            <div class="max-h-52 overflow-y-auto py-1.5">
              <button
                v-for="(m, idx) in catMatches"
                :key="m.item.id"
                type="button"
                @mousedown.prevent="selectCategory(m.item)"
                @mouseenter="catHighlightIdx = idx"
                class="w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between gap-2 transition-colors"
                :class="
                  idx === catHighlightIdx
                    ? 'bg-[#FFF5F0] text-[#191C1F]'
                    : 'text-[#374151] hover:bg-[#F7F8FA]'
                "
              >
                <span class="flex items-center gap-2.5 min-w-0">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ backgroundColor: m.item.color }" />
                  <span class="font-semibold truncate">{{ m.item.name }}</span>
                  <span
                    v-if="catTrimmed && (m.matchType === 'phonetic' || m.matchType === 'fuzzy')"
                    class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 shrink-0"
                  >
                    ¿Quisiste decir?
                  </span>
                </span>
                <Check v-if="categoryId === m.item.id" class="w-4 h-4 text-[#FF692D] shrink-0" />
              </button>

              <div v-if="catMatches.length === 0" class="px-4 py-3 text-xs text-[#7A828E]">
                No encontramos ninguna categoría llamada "{{ catTrimmed }}".
              </div>
            </div>

            <!-- Footer at the bottom: Spelling Duplicate Guard OR Add New Option -->
            <div v-if="showCatCreateFooter" class="border-t border-[#EFEFF2] bg-[#FAFBFD] p-3">
              <!-- Case 1: Strict spelling duplicate -> Block creation & offer existing -->
              <div v-if="catDupCheck.strict" class="space-y-2">
                <div class="flex items-start gap-2 text-xs text-rose-700">
                  <ShieldAlert class="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Ya existe <strong>"{{ catDupCheck.strict.name }}"</strong>. Evitamos duplicados por ortografía.
                  </span>
                </div>
                <button
                  type="button"
                  @mousedown.prevent="selectCategory(catDupCheck.strict.item)"
                  class="mf-btn-dark w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Check class="w-3.5 h-3.5" /> Usar "{{ catDupCheck.strict.name }}"
                </button>
              </div>

              <!-- Case 2: Close similar match -> Warn & prioritize existing, allow intentional override -->
              <div v-else-if="catDupCheck.similar.length > 0" class="space-y-2">
                <div class="flex items-start gap-2 text-xs text-amber-800">
                  <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Se parece mucho a <strong>"{{ catDupCheck.similar[0].name }}"</strong>. ¿Quieres usarla para no duplicar?
                  </span>
                </div>
                <div class="flex flex-wrap gap-2">
                  <button
                    type="button"
                    @mousedown.prevent="selectCategory(catDupCheck.similar[0].item)"
                    class="mf-btn-dark flex-1 py-2 px-3 rounded-xl text-xs font-bold"
                  >
                    Usar "{{ catDupCheck.similar[0].name }}"
                  </button>
                  <button
                    type="button"
                    :disabled="quickCreating"
                    @mousedown.prevent="createCategoryFromSearch(true)"
                    class="mf-btn-secondary py-2 px-3 rounded-xl text-xs font-semibold"
                  >
                    + Agregar igual
                  </button>
                </div>
              </div>

              <!-- Case 3: Not found & spelling clean -> Clean Add at the bottom -->
              <div v-else class="space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5">
                    <span class="text-[10px] font-semibold text-[#7A828E]">Color:</span>
                    <button
                      v-for="sw in CATEGORY_COLOR_SWATCHES.slice(0, 6)"
                      :key="sw"
                      type="button"
                      @mousedown.prevent="newCatColor = sw"
                      class="w-4 h-4 rounded-full transition-transform hover:scale-110"
                      :class="newCatColor === sw ? 'ring-2 ring-offset-1 ring-[#191C1F] scale-110' : ''"
                      :style="{ backgroundColor: sw }"
                    />
                  </div>
                  <span class="text-[10px] font-semibold text-[#8A929E]">{{ kindLabel }}</span>
                </div>
                <button
                  type="button"
                  :disabled="quickCreating"
                  @mousedown.prevent="createCategoryFromSearch(false)"
                  class="mf-btn-primary w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Plus class="w-4 h-4" />
                  <span>{{ quickCreating ? 'Creando...' : `Agregar categoría "${catTrimmed}"` }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Smart Searchable Subcategory Combobox (NO chip wall) -->
        <div v-if="selectedCategory" class="relative" @click.stop>
          <div class="flex items-center justify-between mb-1.5">
            <label class="text-xs font-semibold text-[#606770]">
              Subcategoría <span class="font-normal text-[#8A929E]">· {{ selectedCategory.name }}</span>
            </label>
            <button
              v-if="selectedSubcategory"
              type="button"
              @click="selectSubcategory(null)"
              class="text-[11px] font-semibold text-[#8A929E] hover:text-[#191C1F]"
            >
              Sin subcategoría
            </button>
          </div>

          <div
            class="relative flex items-center bg-[#F8F9FB] border rounded-xl transition-all"
            :class="subOpen ? 'bg-white border-[#FF692D] ring-2 ring-[#FF692D]/15' : 'border-[#E2E5EA] hover:border-[#C5CCD6]'"
          >
            <Search class="w-4 h-4 text-[#9AA2AE] ml-3.5 shrink-0" />

            <input
              ref="subInputRef"
              type="text"
              :value="subOpen ? subQuery : (selectedSubcategory?.name ?? '')"
              @focus="openSubDropdown()"
              @input="subQuery = ($event.target as HTMLInputElement).value; subOpen = true"
              @keydown="onSubKeydown"
              :placeholder="selectedSubcategory ? `Buscar otra... (actual: ${selectedSubcategory.name})` : 'Buscar o agregar subcategoría...'"
              class="w-full px-3 py-2.5 text-sm font-semibold text-[#191C1F] placeholder:font-normal placeholder:text-[#8A929E] bg-transparent focus:outline-none"
            />

            <button
              v-if="subOpen && subQuery"
              type="button"
              @click="subQuery = ''; subInputRef?.focus()"
              class="p-1.5 text-[#9AA2AE] hover:text-[#191C1F] mr-1 rounded-md"
              aria-label="Limpiar búsqueda"
            >
              <X class="w-4 h-4" />
            </button>
            <button
              type="button"
              @click="subOpen ? (subOpen = false, subQuery = '') : (openSubDropdown(), subInputRef?.focus())"
              class="p-2 text-[#8A929E] hover:text-[#191C1F] mr-1 rounded-md"
              aria-label="Desplegar subcategorías"
            >
              <ChevronDown class="w-4 h-4 transition-transform duration-150" :class="subOpen ? 'rotate-180 text-[#FF692D]' : ''" />
            </button>
          </div>

          <!-- Subcategory Dropdown Panel -->
          <div
            v-if="subOpen"
            class="absolute left-0 right-0 mt-1.5 z-30 bg-white border border-[#E2E5EA] rounded-2xl shadow-[0_14px_34px_-8px_rgba(16,24,40,0.18)] overflow-hidden"
          >
            <div class="max-h-48 overflow-y-auto py-1.5">
              <button
                v-for="(m, idx) in subMatches"
                :key="m.item.id"
                type="button"
                @mousedown.prevent="selectSubcategory(m.item)"
                @mouseenter="subHighlightIdx = idx"
                class="w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between gap-2 transition-colors"
                :class="
                  idx === subHighlightIdx
                    ? 'bg-[#FFF5F0] text-[#191C1F]'
                    : 'text-[#374151] hover:bg-[#F7F8FA]'
                "
              >
                <span class="flex items-center gap-2 min-w-0">
                  <span class="font-semibold truncate">{{ m.item.name }}</span>
                  <span
                    v-if="subTrimmed && (m.matchType === 'phonetic' || m.matchType === 'fuzzy')"
                    class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 shrink-0"
                  >
                    ¿Quisiste decir?
                  </span>
                </span>
                <Check v-if="subcategoryId === m.item.id" class="w-4 h-4 text-[#FF692D] shrink-0" />
              </button>

              <div v-if="subMatches.length === 0" class="px-4 py-3 text-xs text-[#7A828E]">
                {{
                  subTrimmed
                    ? `No encontramos "${subTrimmed}" en ${selectedCategory.name}.`
                    : `Esta categoría aún no tiene subcategorías. Escribe un nombre para crear la primera.`
                }}
              </div>
            </div>

            <!-- Footer at the bottom: Spelling Duplicate Guard OR Add New Option -->
            <div v-if="showSubCreateFooter" class="border-t border-[#EFEFF2] bg-[#FAFBFD] p-3">
              <!-- Strict spelling duplicate -->
              <div v-if="subDupCheck.strict" class="space-y-2">
                <div class="flex items-start gap-2 text-xs text-rose-700">
                  <ShieldAlert class="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Ya existe <strong>"{{ subDupCheck.strict.name }}"</strong> en {{ selectedCategory.name }}. Evitamos duplicados por ortografía.
                  </span>
                </div>
                <button
                  type="button"
                  @mousedown.prevent="selectSubcategory(subDupCheck.strict.item)"
                  class="mf-btn-dark w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Check class="w-3.5 h-3.5" /> Usar "{{ subDupCheck.strict.name }}"
                </button>
              </div>

              <!-- Close similar match -->
              <div v-else-if="subDupCheck.similar.length > 0" class="space-y-2">
                <div class="flex items-start gap-2 text-xs text-amber-800">
                  <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Se parece mucho a <strong>"{{ subDupCheck.similar[0].name }}"</strong>. ¿Quieres usarla?
                  </span>
                </div>
                <div class="flex flex-wrap gap-2">
                  <button
                    type="button"
                    @mousedown.prevent="selectSubcategory(subDupCheck.similar[0].item)"
                    class="mf-btn-dark flex-1 py-2 px-3 rounded-xl text-xs font-bold"
                  >
                    Usar "{{ subDupCheck.similar[0].name }}"
                  </button>
                  <button
                    type="button"
                    :disabled="quickCreating"
                    @mousedown.prevent="createSubcategoryFromSearch(true)"
                    class="mf-btn-secondary py-2 px-3 rounded-xl text-xs font-semibold"
                  >
                    + Agregar igual
                  </button>
                </div>
              </div>

              <!-- Clean Add at the bottom -->
              <button
                v-else
                type="button"
                :disabled="quickCreating"
                @mousedown.prevent="createSubcategoryFromSearch(false)"
                class="mf-btn-primary w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Plus class="w-4 h-4" />
                <span>{{ quickCreating ? 'Creando...' : `Agregar subcategoría "${subTrimmed}"` }}</span>
              </button>
            </div>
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
            :disabled="props.busy || quickCreating"
            class="mf-btn-primary w-full py-3.5 rounded-xl font-bold text-sm disabled:opacity-50"
          >
            {{ props.busy ? 'Guardando...' : props.editing ? 'Guardar cambios' : 'Guardar movimiento' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
