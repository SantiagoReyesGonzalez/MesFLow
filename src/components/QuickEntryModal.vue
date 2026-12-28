<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  FolderPlus,
  Plus,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-vue-next';
import { currentBogotaDate } from '@shared/finance';
import {
  PAYMENT_METHODS,
  type Category,
  type EntryKind,
  type SavingsPocket,
  type Subcategory,
  type TransactionRecord,
} from '@shared/types';
import {
  CATEGORY_COLOR_SWATCHES,
  formatCopInput,
  normalizeSearchText,
  parseCopInput,
} from '../lib/api';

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
  }) => Promise<Category | null>;
  onQuickCreateSubcategory?: (payload: {
    category_id: string;
    name: string;
    monthly_budget_cop: number | null;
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

// Smart search & quick-create state
const catSearch = ref('');
const quickCreateMode = ref<null | 'category' | 'subcategory'>(null);
const quickCreateName = ref('');
const quickCreateColor = ref(CATEGORY_COLOR_SWATCHES[0]);
const quickCreateBudget = ref('');
const quickCreating = ref(false);
const quickCreateInputRef = ref<HTMLInputElement | null>(null);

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

const availableCategoryMap = computed(() => new Map(availableCategories.value.map((c) => [c.id, c])));

const selectedCategory = computed(() => availableCategoryMap.value.get(categoryId.value) ?? null);

const availableSubcategories = computed(() =>
  props.subcategories.filter((s) => s.category_id === categoryId.value && s.is_archived === 0)
);

const allSubcategoriesForKind = computed(() =>
  props.subcategories.filter((s) => s.is_archived === 0 && availableCategoryMap.value.has(s.category_id))
);

const activePockets = computed(() => props.pockets.filter((p) => p.is_archived === 0));

const normalizedQuery = computed(() => normalizeSearchText(catSearch.value));

const filteredCategories = computed(() => {
  const q = normalizedQuery.value;
  if (!q) return availableCategories.value;
  return availableCategories.value.filter((c) => normalizeSearchText(c.name).includes(q));
});

const filteredSubMatches = computed(() => {
  const q = normalizedQuery.value;
  if (!q) return [];
  return allSubcategoriesForKind.value
    .filter((s) => normalizeSearchText(s.name).includes(q))
    .map((s) => ({
      sub: s,
      parent: availableCategoryMap.value.get(s.category_id)!,
    }));
});

const hasExactCategoryMatch = computed(() => {
  const q = normalizedQuery.value;
  if (!q) return true;
  return availableCategories.value.some((c) => normalizeSearchText(c.name) === q);
});

const hasExactSubcategoryMatch = computed(() => {
  const q = normalizedQuery.value;
  if (!q) return true;
  return availableSubcategories.value.some((s) => normalizeSearchText(s.name) === q);
});

const showSearchQuickCreate = computed(
  () =>
    normalizedQuery.value.length >= 2 &&
    (!hasExactCategoryMatch.value || (Boolean(selectedCategory.value) && !hasExactSubcategoryMatch.value))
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

function resetQuickCreate() {
  catSearch.value = '';
  quickCreateMode.value = null;
  quickCreateName.value = '';
  quickCreateBudget.value = '';
}

watch(
  () => [props.open, props.editing, props.initialKind, props.initialPocketId] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    formError.value = '';
    resetQuickCreate();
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
  catSearch.value = '';
  quickCreateMode.value = null;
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

function selectCategoryFromSearch(cat: Category) {
  categoryId.value = cat.id;
  catSearch.value = '';
  quickCreateMode.value = null;
}

function selectSubcategoryFromSearch(sub: Subcategory) {
  categoryId.value = sub.category_id;
  nextTick(() => {
    subcategoryId.value = sub.id;
  });
  catSearch.value = '';
  quickCreateMode.value = null;
}

async function openInlineQuickCreate(mode: 'category' | 'subcategory', prefill = '') {
  quickCreateMode.value = mode;
  quickCreateName.value = prefill.trim();
  quickCreateBudget.value = '';
  quickCreateColor.value =
    CATEGORY_COLOR_SWATCHES[availableCategories.value.length % CATEGORY_COLOR_SWATCHES.length];
  await nextTick();
  quickCreateInputRef.value?.focus();
}

async function createCategoryNow(nameRaw: string, color = quickCreateColor.value, budgetRaw = '') {
  const name = nameRaw.trim();
  if (name.length < 2 || !props.onQuickCreateCategory || quickCreating.value) return;
  quickCreating.value = true;
  try {
    const budget = parseCopInput(budgetRaw);
    const created = await props.onQuickCreateCategory({
      name,
      kind: kind.value,
      color,
      monthly_budget_cop: budget > 0 ? budget : null,
    });
    if (created) {
      categoryId.value = created.id;
      subcategoryId.value = '';
      resetQuickCreate();
    }
  } finally {
    quickCreating.value = false;
  }
}

async function createSubcategoryNow(nameRaw: string, budgetRaw = '') {
  const name = nameRaw.trim();
  if (name.length < 2 || !categoryId.value || !props.onQuickCreateSubcategory || quickCreating.value) return;
  quickCreating.value = true;
  try {
    const budget = parseCopInput(budgetRaw);
    const created = await props.onQuickCreateSubcategory({
      category_id: categoryId.value,
      name,
      monthly_budget_cop: budget > 0 ? budget : null,
    });
    if (created) {
      subcategoryId.value = created.id;
      resetQuickCreate();
    }
  } finally {
    quickCreating.value = false;
  }
}

function submitInlineQuickCreate() {
  if (quickCreateMode.value === 'category') {
    void createCategoryNow(quickCreateName.value, quickCreateColor.value, quickCreateBudget.value);
  } else if (quickCreateMode.value === 'subcategory') {
    void createSubcategoryNow(quickCreateName.value, quickCreateBudget.value);
  }
}

function onSearchEnter() {
  if (filteredCategories.value.length === 1 && filteredSubMatches.value.length === 0) {
    selectCategoryFromSearch(filteredCategories.value[0]);
    return;
  }
  if (filteredSubMatches.value.length === 1 && filteredCategories.value.length === 0) {
    selectSubcategoryFromSearch(filteredSubMatches.value[0].sub);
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
    <div class="w-full sm:max-w-[520px] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-[#E6E8EC] max-h-[92vh] overflow-y-auto">
      <div class="sticky top-0 z-10 bg-white border-b border-[#EFEFF2] px-6 py-4 flex items-center justify-between rounded-t-3xl sm:rounded-t-2xl">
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

        <!-- Smart Searchable Category & Subcategory Picker -->
        <div class="space-y-3 rounded-2xl bg-[#FAFBFD] border border-[#EAECEF] p-3.5">
          <!-- Smart Search Bar -->
          <div class="relative">
            <Search class="w-4 h-4 text-[#9AA2AE] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              v-model="catSearch"
              @keydown.enter.prevent="onSearchEnter"
              placeholder="Buscar o crear categoría / subcategoría..."
              class="w-full pl-9 pr-8 py-2 text-xs font-medium bg-white border border-[#E2E5EA] rounded-xl focus:outline-none focus:border-[#FF692D] focus:ring-2 focus:ring-[#FF692D]/15 transition"
            />
            <button
              v-if="catSearch"
              type="button"
              @click="catSearch = ''"
              class="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#9AA2AE] hover:text-[#191C1F] rounded-md"
              aria-label="Limpiar búsqueda"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>

          <!-- Search Results Mode -->
          <template v-if="normalizedQuery">
            <div v-if="filteredCategories.length > 0" class="space-y-1.5">
              <div class="text-[11px] font-semibold text-[#7A828E]">Categorías encontradas</div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="cat in filteredCategories"
                  :key="cat.id"
                  type="button"
                  @click="selectCategoryFromSearch(cat)"
                  class="px-3 py-1.5 rounded-full text-xs font-semibold border transition-all duration-150 active:scale-95 inline-flex items-center gap-1.5"
                  :class="
                    categoryId === cat.id
                      ? 'bg-[#191C1F] text-white border-[#191C1F] shadow-xs'
                      : 'bg-white text-[#4A525D] border-[#E2E5EA] hover:border-[#9AA2AE] hover:text-[#191C1F]'
                  "
                >
                  <span class="w-2 h-2 rounded-full" :style="{ backgroundColor: cat.color }" />
                  <span>{{ cat.name }}</span>
                  <Check v-if="categoryId === cat.id" class="w-3 h-3 text-emerald-400" />
                </button>
              </div>
            </div>

            <div v-if="filteredSubMatches.length > 0" class="space-y-1.5">
              <div class="text-[11px] font-semibold text-[#7A828E]">Subcategorías encontradas</div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="m in filteredSubMatches"
                  :key="m.sub.id"
                  type="button"
                  @click="selectSubcategoryFromSearch(m.sub)"
                  class="px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all duration-150 active:scale-95 inline-flex items-center gap-1.5"
                  :class="
                    subcategoryId === m.sub.id
                      ? 'bg-[#FFF1EB] text-[#D94E18] border-[#FF692D]'
                      : 'bg-white text-[#4A525D] border-[#E2E5EA] hover:border-[#FFC5AD] hover:bg-[#FFF9F6]'
                  "
                >
                  <span class="w-2 h-2 rounded-full shrink-0" :style="{ backgroundColor: m.parent.color }" />
                  <span>{{ m.sub.name }}</span>
                  <span class="text-[10px] font-normal text-[#8A929E]">en {{ m.parent.name }}</span>
                </button>
              </div>
            </div>

            <!-- Instant Quick-Create Options when not found -->
            <div
              v-if="showSearchQuickCreate && props.onQuickCreateCategory"
              class="rounded-xl bg-[#FFF6F2] border border-[#FFD6C4] p-3 space-y-2.5"
            >
              <div class="flex items-center gap-1.5 text-[11px] font-bold text-[#C94412]">
                <Sparkles class="w-3.5 h-3.5 shrink-0" />
                <span>¿No existe "{{ catSearch.trim() }}"? Créala en un toque:</span>
              </div>

              <div class="flex flex-wrap gap-2">
                <button
                  v-if="!hasExactCategoryMatch"
                  type="button"
                  :disabled="quickCreating"
                  @click="createCategoryNow(catSearch)"
                  class="mf-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  <FolderPlus class="w-3.5 h-3.5" />
                  <span>Crear categoría "{{ catSearch.trim() }}" ({{ kindLabel }})</span>
                </button>

                <button
                  v-if="selectedCategory && !hasExactSubcategoryMatch && props.onQuickCreateSubcategory"
                  type="button"
                  :disabled="quickCreating"
                  @click="createSubcategoryNow(catSearch)"
                  class="mf-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  <Tag class="w-3.5 h-3.5" />
                  <span>Crear subcategoría en "{{ selectedCategory.name }}"</span>
                </button>
              </div>

              <!-- Optional quick color picker for new category -->
              <div v-if="!hasExactCategoryMatch" class="flex items-center gap-1.5 pt-0.5">
                <span class="text-[10px] font-semibold text-[#7A828E] mr-1">Color:</span>
                <button
                  v-for="sw in CATEGORY_COLOR_SWATCHES"
                  :key="sw"
                  type="button"
                  @click="quickCreateColor = sw"
                  class="w-4 h-4 rounded-full transition-transform hover:scale-110"
                  :class="quickCreateColor === sw ? 'ring-2 ring-offset-1 ring-[#191C1F] scale-110' : ''"
                  :style="{ backgroundColor: sw }"
                  :aria-label="`Color ${sw}`"
                />
              </div>
            </div>
          </template>

          <!-- Default Browse Mode (when search is empty) -->
          <template v-else>
            <!-- Category Chips -->
            <div>
              <div class="flex items-center justify-between mb-1.5">
                <label class="text-xs font-semibold text-[#606770]">Categoría</label>
                <span class="text-[10px] text-[#8A929E]">{{ availableCategories.length }} disponibles</span>
              </div>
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
                <button
                  v-if="props.onQuickCreateCategory"
                  type="button"
                  @click="openInlineQuickCreate('category')"
                  class="px-2.5 py-1.5 rounded-full text-xs font-bold border border-dashed border-[#FF692D]/60 text-[#D94E18] bg-[#FFF5F0] hover:bg-[#FFE9DF] hover:border-[#FF692D] transition-all inline-flex items-center gap-1"
                >
                  <Plus class="w-3 h-3" /> Nueva
                </button>
              </div>
            </div>

            <!-- Subcategory Chips -->
            <div v-if="selectedCategory">
              <div class="flex items-center justify-between mb-1.5">
                <label class="text-xs font-semibold text-[#606770]">
                  Subcategoría <span class="font-normal text-[#8A929E]">· {{ selectedCategory.name }}</span>
                </label>
              </div>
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
                      : 'bg-white text-[#5A626E] border-[#E6E8EC] hover:border-[#FFC5AD] hover:bg-[#FFF9F6] hover:text-[#191C1F]'
                  "
                >
                  {{ sub.name }}
                </button>
                <button
                  v-if="props.onQuickCreateSubcategory"
                  type="button"
                  @click="openInlineQuickCreate('subcategory')"
                  class="px-2.5 py-1 rounded-full text-xs font-bold border border-dashed border-[#C7CDD6] text-[#5A626E] bg-white hover:border-[#FF692D] hover:text-[#D94E18] hover:bg-[#FFF5F0] transition-all inline-flex items-center gap-1"
                >
                  <Plus class="w-3 h-3" /> Nueva subcategoría
                </button>
              </div>
            </div>

            <!-- Compact Inline Quick-Create Drawer inside Modal -->
            <div
              v-if="quickCreateMode"
              class="rounded-xl bg-white border border-[#FFD6C4] p-3 space-y-2.5 shadow-xs"
            >
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-[#191C1F]">
                  {{
                    quickCreateMode === 'category'
                      ? `Nueva categoría (${kindLabel})`
                      : `Nueva subcategoría en ${selectedCategory?.name}`
                  }}
                </span>
                <button
                  type="button"
                  @click="quickCreateMode = null"
                  class="p-1 text-[#9AA2AE] hover:text-[#191C1F] rounded-md"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              </div>

              <div class="flex gap-2">
                <input
                  ref="quickCreateInputRef"
                  type="text"
                  v-model="quickCreateName"
                  @keydown.enter.prevent="submitInlineQuickCreate"
                  :placeholder="quickCreateMode === 'category' ? 'Ej. Mascotas, Salud...' : 'Ej. Veterinaria, Farmacia...'"
                  class="flex-1 px-3 py-1.5 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-lg focus:outline-none focus:bg-white focus:border-[#FF692D]"
                />
                <input
                  v-if="kind === 'base_expense' || kind === 'variable_expense'"
                  type="text"
                  inputmode="numeric"
                  :value="quickCreateBudget"
                  @input="quickCreateBudget = formatCopInput(($event.target as HTMLInputElement).value)"
                  @keydown.enter.prevent="submitInlineQuickCreate"
                  placeholder="Tope opc."
                  class="w-24 px-2.5 py-1.5 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-lg tabular-nums focus:outline-none focus:bg-white focus:border-[#FF692D]"
                />
                <button
                  type="button"
                  :disabled="quickCreating || quickCreateName.trim().length < 2"
                  @click="submitInlineQuickCreate"
                  class="mf-btn-primary px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-40"
                >
                  Crear
                </button>
              </div>

              <div v-if="quickCreateMode === 'category'" class="flex items-center gap-1.5">
                <span class="text-[10px] font-semibold text-[#7A828E] mr-1">Color:</span>
                <button
                  v-for="sw in CATEGORY_COLOR_SWATCHES"
                  :key="sw"
                  type="button"
                  @click="quickCreateColor = sw"
                  class="w-4 h-4 rounded-full transition-transform hover:scale-110"
                  :class="quickCreateColor === sw ? 'ring-2 ring-offset-1 ring-[#191C1F] scale-110' : ''"
                  :style="{ backgroundColor: sw }"
                />
              </div>
            </div>
          </template>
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
