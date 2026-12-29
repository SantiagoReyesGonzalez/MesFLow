<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  AlertTriangle,
  Archive,
  FolderPlus,
  Pencil,
  Plus,
  Repeat,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-vue-next';
import { computeEffectiveCategoryBudget, formatCop } from '@shared/finance';
import { findSpellingDuplicates, smartMatchList } from '@shared/fuzzy';
import type { Category, EntryKind, RecurringTemplate, Subcategory } from '@shared/types';
import { useDialog } from '../composables/useDialog';
import { CATEGORY_COLOR_SWATCHES, formatCopInput, parseCopInput } from '../lib/api';

const dialog = useDialog();

const props = defineProps<{
  categories: Category[];
  subcategories: Subcategory[];
  templates: RecurringTemplate[];
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'create-category', payload: {
    name: string;
    kind: EntryKind;
    color: string;
    monthly_budget_cop: number | null;
    force?: boolean;
    add_to_checklist?: boolean;
    due_day?: number;
  }): void;
  (e: 'update-category', id: string, payload: Partial<Category>): void;
  (e: 'create-subcategory', payload: { category_id: string; name: string; monthly_budget_cop: number | null; force?: boolean }): void;
  (e: 'update-subcategory', id: string, payload: Partial<Subcategory>): void;
  (e: 'create-template', payload: { category_id: string; subcategory_id: string | null; title: string; default_amount_cop: number; due_day: number; default_paid_by?: string }): void;
  (e: 'delete-template', id: string): void;
}>();

// Smart Fuzzy Search + Quick Create state
const searchQuery = ref('');
const kindFilter = ref<'all' | EntryKind>('all');
const showFullCreateForm = ref(false);
const quickTab = ref<'category' | 'subcategory'>('category');
const quickKind = ref<EntryKind>('variable_expense');
const quickBudget = ref('');
const quickColor = ref(CATEGORY_COLOR_SWATCHES[0]);
const quickParentCatId = ref('');
const quickAddToChecklist = ref(true);
const quickDueDay = ref(10);

// Standard Create Category form
const newCatName = ref('');
const newCatKind = ref<EntryKind>('variable_expense');
const newCatBudget = ref('');
const newCatColor = ref(CATEGORY_COLOR_SWATCHES[0]);
const newCatAddToChecklist = ref(true);
const newCatDueDay = ref(10);

// Inline Subcategory drafts
const subDraftName = ref<Record<string, string>>({});
const subDraftBudget = ref<Record<string, string>>({});

// Fixed Recurring Template form
const tplTitle = ref('');
const tplCategoryId = ref('');
const tplSubcategoryId = ref('');
const tplAmount = ref('');
const tplDueDay = ref(5);

const activeCategories = computed(() => props.categories.filter((c) => c.is_archived === 0));
const activeSubcategories = computed(() => props.subcategories.filter((s) => s.is_archived === 0));
const baseCategories = computed(() => activeCategories.value.filter((c) => c.kind === 'base_expense'));
const activeTemplates = computed(() => props.templates.filter((t) => t.is_active === 1));

const searchTrimmed = computed(() => searchQuery.value.trim());

// Fuzzy match IDs across categories and subcategories (handles Spanish typos & phonetics!)
const matchedCategoryIds = computed(() => {
  if (!searchTrimmed.value) return new Set<string>();
  return new Set(smartMatchList(searchTrimmed.value, activeCategories.value, (c) => c.name).map((m) => m.item.id));
});

const matchedSubcategoryIds = computed(() => {
  if (!searchTrimmed.value) return new Set<string>();
  return new Set(smartMatchList(searchTrimmed.value, activeSubcategories.value, (s) => s.name).map((m) => m.item.id));
});

const selectedQuickParentId = computed({
  get: () => quickParentCatId.value || activeCategories.value[0]?.id || '',
  set: (val: string) => {
    quickParentCatId.value = val;
  },
});

const effectiveQuickKind = computed<EntryKind>(() =>
  kindFilter.value === 'all' ? quickKind.value : kindFilter.value
);

// Duplicate validation for Quick-Create from Search
const quickDupCheck = computed(() => {
  if (searchTrimmed.value.length < 2) return { strict: null, similar: [] };
  if (quickTab.value === 'category') {
    const scope = activeCategories.value.filter((c) => c.kind === effectiveQuickKind.value);
    return findSpellingDuplicates(searchTrimmed.value, scope, (c) => c.name);
  }
  const scope = activeSubcategories.value.filter((s) => s.category_id === selectedQuickParentId.value);
  return findSpellingDuplicates(searchTrimmed.value, scope, (s) => s.name);
});

// Live spelling duplicate check for the full "+ Nueva categoría" form
const newCatDupCheck = computed(() => {
  if (newCatName.value.trim().length < 2) return { strict: null, similar: [] };
  const scope = activeCategories.value.filter((c) => c.kind === newCatKind.value);
  return findSpellingDuplicates(newCatName.value.trim(), scope, (c) => c.name);
});

const groupedSections = computed(() => {
  const sections: Array<{ kind: EntryKind; title: string; subtitle: string }> = [
    { kind: 'base_expense', title: 'Gastos Base (Fijos / Esenciales)', subtitle: 'Servicios, mercado, hijos, universidad y transporte' },
    { kind: 'variable_expense', title: 'Gastos Variables / Fugas', subtitle: 'Domicilios, salidas y gustos con topes mensuales' },
    { kind: 'income', title: 'Ingresos del Hogar', subtitle: 'Sueldos, primas, cesantías y extras' },
    { kind: 'savings', title: 'Ahorros', subtitle: 'Abonos hacia bolsillos y patrimonio' },
  ];
  const hasQuery = Boolean(searchTrimmed.value);
  return sections
    .filter((s) => kindFilter.value === 'all' || s.kind === kindFilter.value)
    .map((s) => {
      const items = activeCategories.value.filter((c) => {
        if (c.kind !== s.kind) return false;
        if (!hasQuery) return true;
        if (matchedCategoryIds.value.has(c.id)) return true;
        return activeSubcategories.value.some(
          (sub) => sub.category_id === c.id && matchedSubcategoryIds.value.has(sub.id)
        );
      });
      return { ...s, items };
    })
    .filter((s) => !hasQuery || s.items.length > 0);
});

const totalVisibleCategories = computed(() =>
  groupedSections.value.reduce((acc, s) => acc + s.items.length, 0)
);

// Show the bottom-of-results Quick-Create panel whenever user searches >= 2 chars
const showQuickCreateAtBottom = computed(() => searchTrimmed.value.length >= 2);

const tplSubOptions = computed(() =>
  activeSubcategories.value.filter((s) => s.category_id === (tplCategoryId.value || baseCategories.value[0]?.id))
);

function isSubHighlighted(sub: Subcategory): boolean {
  return Boolean(searchTrimmed.value) && matchedSubcategoryIds.value.has(sub.id);
}

async function submitQuickCreate(force = false) {
  const name = searchTrimmed.value;
  if (name.length < 2) return;
  if (quickDupCheck.value.strict) {
    await dialog.alert({
      title: 'Categoría duplicada por ortografía',
      description: `Ya existe "${quickDupCheck.value.strict.name}". Para mantener tus reportes limpios no creamos duplicados con faltas ortográficas.`,
      highlight: quickDupCheck.value.strict.name,
      tone: 'warning',
    });
    return;
  }
  if (!force && quickDupCheck.value.similar.length > 0) {
    const ok = await dialog.confirm({
      title: 'Nombre muy parecido encontrado',
      description: `Ya tienes "${quickDupCheck.value.similar[0].name}". ¿Seguro que quieres crear "${name}" como un elemento distinto?`,
      highlight: `Existente: ${quickDupCheck.value.similar[0].name}`,
      highlightSub: `Nuevo: ${name}`,
      confirmText: 'Sí, crear de todas formas',
      cancelText: 'Cancelar y usar la existente',
      tone: 'warning',
    });
    if (!ok) return;
    force = true;
  }

  const budgetVal = parseCopInput(quickBudget.value);
  if (quickTab.value === 'category') {
    const isBase = effectiveQuickKind.value === 'base_expense';
    emit('create-category', {
      name,
      kind: effectiveQuickKind.value,
      color: quickColor.value,
      monthly_budget_cop: budgetVal > 0 ? budgetVal : null,
      force,
      add_to_checklist: isBase && quickAddToChecklist.value,
      due_day: Math.min(31, Math.max(1, Number(quickDueDay.value) || 10)),
    });
  } else {
    const targetCatId = selectedQuickParentId.value;
    if (!targetCatId) return;
    emit('create-subcategory', {
      category_id: targetCatId,
      name,
      monthly_budget_cop: budgetVal > 0 ? budgetVal : null,
      force,
    });
  }
  searchQuery.value = '';
  quickBudget.value = '';
}

async function submitCategory() {
  const name = newCatName.value.trim();
  if (name.length < 2) return;
  if (newCatDupCheck.value.strict) {
    await dialog.alert({
      title: 'Categoría duplicada por ortografía',
      description: `Ya existe "${newCatDupCheck.value.strict.name}". Evitamos duplicados por tildes o errores de escritura.`,
      highlight: newCatDupCheck.value.strict.name,
      tone: 'warning',
    });
    return;
  }
  let force = false;
  if (newCatDupCheck.value.similar.length > 0) {
    const ok = await dialog.confirm({
      title: 'Existe una categoría muy parecida',
      description: `Ya tienes "${newCatDupCheck.value.similar[0].name}". ¿Seguro que deseas crear "${name}" aparte?`,
      highlight: newCatDupCheck.value.similar[0].name,
      confirmText: 'Sí, crear aparte',
      tone: 'warning',
    });
    if (!ok) return;
    force = true;
  }

  const budgetVal = parseCopInput(newCatBudget.value);
  emit('create-category', {
    name,
    kind: newCatKind.value,
    color: newCatColor.value,
    monthly_budget_cop: budgetVal > 0 ? budgetVal : null,
    force,
    add_to_checklist: newCatKind.value === 'base_expense' && newCatAddToChecklist.value,
    due_day: Math.min(31, Math.max(1, Number(newCatDueDay.value) || 10)),
  });
  newCatName.value = '';
  newCatBudget.value = '';
  showFullCreateForm.value = false;
}

async function submitSubcategory(catId: string) {
  const name = (subDraftName.value[catId] ?? '').trim();
  if (name.length < 2) return;

  const existingInCat = activeSubcategories.value.filter((s) => s.category_id === catId);
  const dup = findSpellingDuplicates(name, existingInCat, (s) => s.name);
  if (dup.strict) {
    await dialog.alert({
      title: 'Subcategoría duplicada por ortografía',
      description: `Ya existe "${dup.strict.name}" en esta categoría. Evitamos duplicados por tildes o errores de escritura.`,
      highlight: dup.strict.name,
      tone: 'warning',
    });
    return;
  }
  let force = false;
  if (dup.similar.length > 0) {
    const ok = await dialog.confirm({
      title: 'Existe una subcategoría muy parecida',
      description: `Ya existe "${dup.similar[0].name}" en esta categoría. ¿Seguro que quieres agregar "${name}"?`,
      highlight: dup.similar[0].name,
      confirmText: 'Sí, agregar igual',
      tone: 'warning',
    });
    if (!ok) return;
    force = true;
  }

  const budgetVal = parseCopInput(subDraftBudget.value[catId] ?? '');
  emit('create-subcategory', {
    category_id: catId,
    name,
    monthly_budget_cop: budgetVal > 0 ? budgetVal : null,
    force,
  });
  subDraftName.value[catId] = '';
  subDraftBudget.value[catId] = '';
}

function effectiveBudget(cat: Category) {
  return computeEffectiveCategoryBudget(cat, props.subcategories);
}

async function editSubBudget(cat: Category, sub: Subcategory) {
  if (cat.kind !== 'base_expense' && cat.kind !== 'variable_expense') return;
  const result = await dialog.promptAmount({
    title: `Tope mensual · ${sub.name}`,
    subtitle: `Pertenece a ${cat.name}. El tope de la categoría se recalculará automáticamente sumando todas sus subcategorías.`,
    label: 'Nuevo tope mensual (COP)',
    initialAmount: sub.monthly_budget_cop,
    placeholder: 'Ej. 160.000',
    confirmText: 'Guardar tope',
    allowEmpty: true,
    emptyActionLabel: 'Quitar tope',
    accentColor: cat.color,
    presets: [50_000, 100_000, 200_000, 500_000],
  });
  if (result === undefined) return;
  emit('update-subcategory', sub.id, { monthly_budget_cop: result && result > 0 ? result : null });
}

async function editCatBudget(cat: Category) {
  const result = await dialog.promptAmount({
    title: `Tope mensual · ${cat.name}`,
    subtitle: 'Define cuánto quieres gastar como máximo al mes en esta categoría para activar alertas en tu tablero.',
    label: 'Nuevo tope mensual (COP)',
    initialAmount: cat.monthly_budget_cop,
    placeholder: 'Ej. 1.200.000',
    helperText: 'Cuando te acerques al 80% o superes este valor, MesFlow lo resaltará en el Detector de fugas.',
    confirmText: 'Guardar tope',
    allowEmpty: true,
    emptyActionLabel: 'Quitar tope',
    accentColor: cat.color,
    presets: cat.kind === 'base_expense' ? [300_000, 600_000, 1_000_000, 1_500_000] : [150_000, 300_000, 500_000, 800_000],
  });
  if (result === undefined) return;
  emit('update-category', cat.id, { monthly_budget_cop: result && result > 0 ? result : null });
}

async function confirmArchiveCategory(cat: Category) {
  const ok = await dialog.confirm({
    title: `¿Archivar "${cat.name}"?`,
    description: 'La categoría dejará de aparecer al registrar nuevos gastos, pero todo tu historial pasado seguirá intacto.',
    highlight: cat.name,
    confirmText: 'Sí, archivar',
    tone: 'warning',
  });
  if (ok) emit('update-category', cat.id, { is_archived: 1 });
}

async function confirmDeleteTemplate(tpl: RecurringTemplate) {
  const ok = await dialog.confirm({
    title: 'Desactivar pago fijo mensual',
    description: 'Dejará de generarse automáticamente en los próximos meses. Los pagos ya registrados no se borran.',
    highlight: `${tpl.title} · ${formatCop(tpl.default_amount_cop)}`,
    highlightSub: `Día sugerido ${tpl.due_day} · ${tpl.default_paid_by}`,
    confirmText: 'Desactivar pago fijo',
    tone: 'danger',
  });
  if (ok) emit('delete-template', tpl.id);
}

function submitTemplate() {
  const catId = tplCategoryId.value || baseCategories.value[0]?.id;
  if (!catId || tplTitle.value.trim().length < 2) return;
  emit('create-template', {
    category_id: catId,
    subcategory_id: tplSubcategoryId.value || null,
    title: tplTitle.value.trim(),
    default_amount_cop: parseCopInput(tplAmount.value),
    due_day: Math.min(31, Math.max(1, Number(tplDueDay.value) || 1)),
  });
  tplTitle.value = '';
  tplAmount.value = '';
}
</script>

<template>
  <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
    <!-- Left 8 Cols: Smart Search + Grouped Categories + Bottom Quick-Create -->
    <div class="xl:col-span-8 space-y-5">
      <!-- Unified Smart Fuzzy Search Bar -->
      <section class="mf-card p-5 space-y-4">
        <div class="flex flex-wrap items-center gap-2.5">
          <div class="relative flex-1 min-w-[240px]">
            <Search class="w-4 h-4 text-[#9AA2AE] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              v-model="searchQuery"
              placeholder="Buscar categoría o subcategoría (tolera errores de ortografía)..."
              class="w-full pl-10 pr-9 py-2.5 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D] focus:ring-2 focus:ring-[#FF692D]/15 transition"
            />
            <button
              v-if="searchQuery"
              type="button"
              @click="searchQuery = ''"
              class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#9AA2AE] hover:text-[#191C1F] rounded-md"
              aria-label="Limpiar búsqueda"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            @click="showFullCreateForm = !showFullCreateForm"
            class="group inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition"
            :class="showFullCreateForm ? 'mf-btn-secondary' : 'mf-btn-primary'"
          >
            <Plus class="w-4 h-4 transition-transform duration-200" :class="showFullCreateForm ? 'rotate-45' : 'group-hover:rotate-90'" />
            <span>{{ showFullCreateForm ? 'Cerrar formulario' : 'Nueva categoría' }}</span>
          </button>
        </div>

        <!-- Kind Filter Pills -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="opt in [
                { v: 'all', l: 'Todas' },
                { v: 'base_expense', l: 'Gastos Base' },
                { v: 'variable_expense', l: 'Variables' },
                { v: 'income', l: 'Ingresos' },
                { v: 'savings', l: 'Ahorros' },
              ]"
              :key="opt.v"
              type="button"
              @click="kindFilter = opt.v as 'all' | EntryKind"
              class="px-3 py-1 rounded-full text-xs font-semibold border transition-all duration-150 active:scale-95"
              :class="
                kindFilter === opt.v
                  ? 'bg-[#191C1F] text-white border-[#191C1F] shadow-xs'
                  : 'bg-white text-[#5A626E] border-[#E2E5EA] hover:border-[#9AA2AE] hover:text-[#191C1F]'
              "
            >
              {{ opt.l }}
            </button>
          </div>
          <span class="text-xs text-[#7A828E] tabular-nums">
            {{ totalVisibleCategories }} categoría{{ totalVisibleCategories === 1 ? '' : 's' }}
          </span>
        </div>

        <!-- Optional Full Create Category Form with Live Spelling Guard -->
        <form
          v-if="showFullCreateForm"
          @submit.prevent="submitCategory"
          class="pt-3 border-t border-[#EFEFF2] space-y-3"
        >
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              v-model="newCatName"
              placeholder="Nombre (ej. Salud extra, Mascotas)"
              class="sm:col-span-4 px-3 py-2 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D]"
            />
            <select v-model="newCatKind" class="sm:col-span-3 px-3 py-2 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl">
              <option value="base_expense">Gasto Base</option>
              <option value="variable_expense">Gasto Variable</option>
              <option value="income">Ingreso</option>
              <option value="savings">Ahorro</option>
            </select>
            <input
              type="text"
              inputmode="numeric"
              :value="newCatBudget"
              @input="newCatBudget = formatCopInput(($event.target as HTMLInputElement).value)"
              placeholder="Tope mensual (opc.)"
              class="sm:col-span-3 px-3 py-2 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl tabular-nums"
            />
            <button
              type="submit"
              :disabled="props.busy || newCatName.trim().length < 2 || Boolean(newCatDupCheck.strict)"
              class="mf-btn-primary sm:col-span-2 px-3 py-2 rounded-xl text-xs font-bold disabled:opacity-40"
            >
              Crear
            </button>
          </div>

          <div v-if="newCatDupCheck.strict" class="flex items-center gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
            <ShieldAlert class="w-4 h-4 shrink-0" />
            <span>Ya existe <strong>"{{ newCatDupCheck.strict.name }}"</strong>. Evitamos duplicados por ortografía.</span>
          </div>
          <div v-else-if="newCatDupCheck.similar.length > 0" class="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            <AlertTriangle class="w-4 h-4 shrink-0 text-amber-600" />
            <span>Muy parecida a <strong>"{{ newCatDupCheck.similar[0].name }}"</strong>. Verifica que no sea un duplicado.</span>
          </div>

          <div
            v-if="newCatKind === 'base_expense'"
            class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#FFF6F2] border border-[#FFD9C8] px-3.5 py-2.5 text-xs"
          >
            <label class="inline-flex items-center gap-2 font-semibold text-[#191C1F] cursor-pointer">
              <input type="checkbox" v-model="newCatAddToChecklist" class="accent-[#FF692D] w-4 h-4 rounded" />
              <span>Incluir también en la lista de <strong>Gastos Base</strong> cada mes</span>
            </label>
            <div v-if="newCatAddToChecklist" class="inline-flex items-center gap-1.5">
              <span class="text-[11px] font-semibold text-[#606770]">Día de pago:</span>
              <input
                type="number"
                min="1"
                max="31"
                v-model.number="newCatDueDay"
                class="w-16 px-2 py-1 text-xs font-bold tabular-nums bg-white border border-[#E2E5EA] rounded-lg"
              />
            </div>
          </div>

          <div class="flex items-center gap-2">
            <span class="text-[11px] font-semibold text-[#7A828E]">Color:</span>
            <button
              v-for="sw in CATEGORY_COLOR_SWATCHES"
              :key="sw"
              type="button"
              @click="newCatColor = sw"
              class="w-5 h-5 rounded-full transition-transform hover:scale-110"
              :class="newCatColor === sw ? 'ring-2 ring-offset-1 ring-[#191C1F] scale-110' : ''"
              :style="{ backgroundColor: sw }"
            />
          </div>
        </form>
      </section>

      <!-- Grouped Category Cards -->
      <section v-for="sec in groupedSections" :key="sec.kind" class="mf-card overflow-hidden">
        <div class="px-5 py-3.5 bg-[#F8F9FB] border-b border-[#EFEFF2] flex items-center justify-between">
          <div>
            <h3 class="text-sm font-bold text-[#191C1F]">{{ sec.title }}</h3>
            <p class="text-[11px] text-[#7A828E]">{{ sec.subtitle }}</p>
          </div>
          <span class="text-[11px] font-bold text-[#8A929E] tabular-nums">{{ sec.items.length }}</span>
        </div>

        <div class="divide-y divide-[#EFEFF2]">
          <div v-for="cat in sec.items" :key="cat.id" class="p-4 sm:px-5 space-y-3 hover:bg-[#FAFBFD] transition-colors duration-150">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-2.5">
                <span class="w-3 h-3 rounded-full" :style="{ backgroundColor: cat.color }" />
                <span class="text-sm font-bold text-[#191C1F]">{{ cat.name }}</span>
              </div>
              <div class="flex items-center gap-2">
                <template v-if="cat.kind === 'base_expense' || cat.kind === 'variable_expense'">
                  <div
                    v-if="effectiveBudget(cat).fromSubcategories"
                    title="Calculado automáticamente sumando los topes de sus subcategorías. Toca cualquier subcategoría para editar su tope."
                    class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#F8F9FB] border border-[#E6E8EC] text-[#191C1F] tabular-nums"
                  >
                    <span>Tope: {{ formatCop(effectiveBudget(cat).budgetCop ?? 0) }}</span>
                    <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700">Auto</span>
                  </div>
                  <button
                    v-else
                    type="button"
                    @click="editCatBudget(cat)"
                    class="group inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#F8F9FB] border border-[#E2E5EA] hover:border-[#FF692D] hover:bg-[#FFF5F0] hover:text-[#D94E18] text-[#191C1F] tabular-nums transition-all duration-150 hover:shadow-2xs active:scale-[0.98]"
                  >
                    <span>Tope: {{ cat.monthly_budget_cop ? formatCop(cat.monthly_budget_cop) : 'Sin tope' }}</span>
                    <Pencil class="w-3 h-3 text-[#9AA2AE] group-hover:text-[#FF692D] transition-colors" />
                  </button>
                </template>
                <button
                  type="button"
                  @click="confirmArchiveCategory(cat)"
                  title="Archivar (conserva historial)"
                  class="p-1.5 text-[#9AA2AE] hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all duration-150 active:scale-95"
                >
                  <Archive class="w-4 h-4" />
                </button>
              </div>
            </div>

            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="sub in activeSubcategories.filter((s) => s.category_id === cat.id)"
                :key="sub.id"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition-colors"
                :class="
                  isSubHighlighted(sub)
                    ? 'bg-[#FFF2EC] border-[#FF692D] text-[#D94E18] font-semibold'
                    : 'bg-[#F6F7F9] hover:bg-white border-[#E6E8EC] hover:border-[#CFD5DF] text-[#4A525D]'
                "
              >
                <button
                  v-if="cat.kind === 'base_expense' || cat.kind === 'variable_expense'"
                  type="button"
                  @click="editSubBudget(cat, sub)"
                  title="Toca para editar el tope de esta subcategoría"
                  class="inline-flex items-center gap-1 hover:text-[#FF692D] transition-colors"
                >
                  <span>{{ sub.name }}</span>
                  <span v-if="sub.monthly_budget_cop" class="text-[10px] text-[#8A929E] tabular-nums">
                    ({{ formatCop(sub.monthly_budget_cop) }})
                  </span>
                </button>
                <span v-else>{{ sub.name }}</span>
                <button
                  type="button"
                  @click="emit('update-subcategory', sub.id, { is_archived: 1 })"
                  class="w-4 h-4 rounded-full inline-flex items-center justify-center text-[#9AA2AE] hover:text-rose-600 hover:bg-rose-50 font-bold transition-colors"
                  title="Archivar subcategoría"
                >
                  ×
                </button>
              </span>
            </div>

            <form @submit.prevent="submitSubcategory(cat.id)" class="flex gap-2">
              <input
                type="text"
                v-model="subDraftName[cat.id]"
                placeholder="Agregar subcategoría..."
                class="flex-1 px-3 py-1.5 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-lg focus:outline-none focus:bg-white focus:border-[#FF692D] transition-colors"
              />
              <input
                type="text"
                inputmode="numeric"
                :value="subDraftBudget[cat.id] ?? ''"
                @input="subDraftBudget[cat.id] = formatCopInput(($event.target as HTMLInputElement).value)"
                placeholder="Tope (opc.)"
                class="w-28 px-2.5 py-1.5 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-lg tabular-nums focus:outline-none focus:bg-white focus:border-[#FF692D] transition-colors"
              />
              <button
                type="submit"
                :disabled="props.busy"
                class="mf-btn-dark px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus class="w-3.5 h-3.5" /> Añadir
              </button>
            </form>
          </div>
        </div>
      </section>

      <!-- Bottom-of-Search Quick-Create Panel (with Spelling Duplicate Guard) -->
      <section
        v-if="showQuickCreateAtBottom"
        class="mf-card p-5 space-y-3 border-[#FFD4C2] bg-[#FFF9F6]"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs font-bold text-[#C94412]">
            <Sparkles class="w-4 h-4 shrink-0" />
            <span>
              {{
                totalVisibleCategories === 0
                  ? `No encontramos "${searchTrimmed}". Agrégala aquí:`
                  : `¿No es ninguna de las anteriores? Agrega "${searchTrimmed}":`
              }}
            </span>
          </div>
          <div class="inline-flex bg-white p-0.5 rounded-lg border border-[#FFE0D1] text-xs font-semibold">
            <button
              type="button"
              @click="quickTab = 'category'"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition"
              :class="quickTab === 'category' ? 'bg-[#FF692D] text-white shadow-2xs' : 'text-[#5A626E] hover:text-[#191C1F]'"
            >
              <FolderPlus class="w-3.5 h-3.5" /> Como categoría
            </button>
            <button
              type="button"
              @click="quickTab = 'subcategory'"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition"
              :class="quickTab === 'subcategory' ? 'bg-[#191C1F] text-white shadow-2xs' : 'text-[#5A626E] hover:text-[#191C1F]'"
            >
              <Tag class="w-3.5 h-3.5" /> Como subcategoría
            </button>
          </div>
        </div>

        <!-- Spelling Guard inside Quick-Create -->
        <div v-if="quickDupCheck.strict" class="flex items-center gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
          <ShieldAlert class="w-4 h-4 shrink-0" />
          <span>
            Ya existe <strong>"{{ quickDupCheck.strict.name }}"</strong>. Evitamos agregar duplicados por ortografía.
          </span>
        </div>

        <template v-else>
          <div v-if="quickDupCheck.similar.length > 0" class="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
            <AlertTriangle class="w-4 h-4 shrink-0 text-amber-600" />
            <span>Se parece mucho a <strong>"{{ quickDupCheck.similar[0].name }}"</strong>. Revisa arriba antes de crear una nueva.</span>
          </div>

          <form @submit.prevent="submitQuickCreate(false)" class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <template v-if="quickTab === 'category'">
              <select
                v-model="quickKind"
                class="sm:col-span-4 px-3 py-2 text-xs font-semibold bg-white border border-[#E2E5EA] rounded-xl"
              >
                <option value="variable_expense">Gasto Variable</option>
                <option value="base_expense">Gasto Base</option>
                <option value="income">Ingreso</option>
                <option value="savings">Ahorro</option>
              </select>
              <input
                type="text"
                inputmode="numeric"
                :value="quickBudget"
                @input="quickBudget = formatCopInput(($event.target as HTMLInputElement).value)"
                placeholder="Tope mensual (opc.)"
                class="sm:col-span-4 px-3 py-2 text-xs bg-white border border-[#E2E5EA] rounded-xl tabular-nums"
              />
              <button
                type="submit"
                :disabled="props.busy"
                class="mf-btn-primary sm:col-span-4 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Plus class="w-3.5 h-3.5" /> Agregar "{{ searchTrimmed }}"
              </button>

              <div
                v-if="effectiveQuickKind === 'base_expense'"
                class="sm:col-span-12 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-[#FFE0D1] px-3 py-2 text-xs"
              >
                <label class="inline-flex items-center gap-2 font-semibold text-[#191C1F] cursor-pointer">
                  <input type="checkbox" v-model="quickAddToChecklist" class="accent-[#FF692D] w-4 h-4 rounded" />
                  <span>Incluir también en <strong>Gastos Base</strong> cada mes</span>
                </label>
                <div v-if="quickAddToChecklist" class="inline-flex items-center gap-1.5">
                  <span class="text-[11px] font-semibold text-[#606770]">Día:</span>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    v-model.number="quickDueDay"
                    class="w-16 px-2 py-1 text-xs font-bold tabular-nums bg-[#F8F9FB] border border-[#E2E5EA] rounded-lg"
                  />
                </div>
              </div>

              <div class="sm:col-span-12 flex items-center gap-2 pt-0.5">
                <span class="text-[11px] font-semibold text-[#7A828E]">Color:</span>
                <button
                  v-for="sw in CATEGORY_COLOR_SWATCHES"
                  :key="sw"
                  type="button"
                  @click="quickColor = sw"
                  class="w-5 h-5 rounded-full transition-transform hover:scale-110"
                  :class="quickColor === sw ? 'ring-2 ring-offset-1 ring-[#191C1F] scale-110' : ''"
                  :style="{ backgroundColor: sw }"
                />
              </div>
            </template>

            <template v-else>
              <select
                v-model="selectedQuickParentId"
                class="sm:col-span-5 px-3 py-2 text-xs font-semibold bg-white border border-[#E2E5EA] rounded-xl"
              >
                <option v-for="c in activeCategories" :key="c.id" :value="c.id">
                  Dentro de: {{ c.name }}
                </option>
              </select>
              <input
                type="text"
                inputmode="numeric"
                :value="quickBudget"
                @input="quickBudget = formatCopInput(($event.target as HTMLInputElement).value)"
                placeholder="Tope mensual (opc.)"
                class="sm:col-span-3 px-3 py-2 text-xs bg-white border border-[#E2E5EA] rounded-xl tabular-nums"
              />
              <button
                type="submit"
                :disabled="props.busy"
                class="mf-btn-dark sm:col-span-4 px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Plus class="w-3.5 h-3.5" /> Agregar subcategoría
              </button>
            </template>
          </form>
        </template>
      </section>
    </div>

    <!-- Right 4 Cols: Fixed Monthly Recurring Templates -->
    <aside class="xl:col-span-4 mf-card p-5 space-y-4">
      <div class="flex items-center gap-2">
        <Repeat class="w-4 h-4 text-[#FF692D]" />
        <div>
          <h2 class="text-sm font-bold text-[#191C1F]">Plantilla de pagos fijos</h2>
          <p class="text-[11px] text-[#7A828E]">Se crean solos cada mes en Gastos Base.</p>
        </div>
      </div>

      <div class="divide-y divide-[#EFEFF2]">
        <div
          v-for="tpl in activeTemplates"
          :key="tpl.id"
          class="py-2.5 px-2 -mx-2 rounded-lg hover:bg-[#F7F8FA] transition-colors flex items-center justify-between gap-2 text-xs"
        >
          <div class="min-w-0">
            <div class="font-semibold text-[#191C1F] truncate">{{ tpl.title }}</div>
            <div class="text-[11px] text-[#8A929E]">Día {{ tpl.due_day }} · {{ tpl.default_paid_by }}</div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="font-bold tabular-nums text-[#191C1F]">{{ formatCop(tpl.default_amount_cop) }}</span>
            <button
              type="button"
              @click="confirmDeleteTemplate(tpl)"
              class="p-1.5 text-[#9AA2AE] hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all active:scale-95"
              title="Desactivar"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <form @submit.prevent="submitTemplate" class="space-y-2.5 pt-3 border-t border-[#EFEFF2]">
        <div class="text-xs font-bold text-[#4F5662]">Agregar pago fijo mensual</div>
        <input
          type="text"
          v-model="tplTitle"
          placeholder="Nombre (ej. Plan celular, Seguro)"
          class="w-full px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl"
        />
        <select v-model="tplCategoryId" class="w-full px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl">
          <option v-for="c in baseCategories" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
        <select v-if="tplSubOptions.length > 0" v-model="tplSubcategoryId" class="w-full px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl">
          <option value="">(Sin subcategoría)</option>
          <option v-for="s in tplSubOptions" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
        <div class="grid grid-cols-2 gap-2">
          <input
            type="text"
            inputmode="numeric"
            :value="tplAmount"
            @input="tplAmount = formatCopInput(($event.target as HTMLInputElement).value)"
            placeholder="Valor COP"
            class="px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl tabular-nums"
          />
          <input
            type="number"
            min="1"
            max="31"
            v-model.number="tplDueDay"
            placeholder="Día (1-31)"
            class="px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl tabular-nums"
          />
        </div>
        <button
          type="submit"
          :disabled="props.busy"
          class="mf-btn-dark w-full py-2.5 rounded-xl text-xs font-bold"
        >
          + Agregar a plantilla mensual
        </button>
      </form>
    </aside>
  </div>
</template>
