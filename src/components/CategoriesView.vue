<script setup lang="ts">
import { computed, ref } from 'vue';
import { Archive, FolderPlus, Pencil, Plus, Repeat, Trash2 } from 'lucide-vue-next';
import { formatCop } from '@shared/finance';
import type { Category, EntryKind, RecurringTemplate, Subcategory } from '@shared/types';
import { useDialog } from '../composables/useDialog';
import { formatCopInput, parseCopInput } from '../lib/api';

const dialog = useDialog();

const props = defineProps<{
  categories: Category[];
  subcategories: Subcategory[];
  templates: RecurringTemplate[];
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'create-category', payload: { name: string; kind: EntryKind; color: string; monthly_budget_cop: number | null }): void;
  (e: 'update-category', id: string, payload: Partial<Category>): void;
  (e: 'create-subcategory', payload: { category_id: string; name: string; monthly_budget_cop: number | null }): void;
  (e: 'update-subcategory', id: string, payload: Partial<Subcategory>): void;
  (e: 'create-template', payload: { category_id: string; subcategory_id: string | null; title: string; default_amount_cop: number; due_day: number }): void;
  (e: 'delete-template', id: string): void;
}>();

const newCatName = ref('');
const newCatKind = ref<EntryKind>('variable_expense');
const newCatBudget = ref('');
const newCatColor = ref('#FF692D');

const subDraftName = ref<Record<string, string>>({});
const subDraftBudget = ref<Record<string, string>>({});

const tplTitle = ref('');
const tplCategoryId = ref('');
const tplSubcategoryId = ref('');
const tplAmount = ref('');
const tplDueDay = ref(5);

const activeCategories = computed(() => props.categories.filter((c) => c.is_archived === 0));
const baseCategories = computed(() => activeCategories.value.filter((c) => c.kind === 'base_expense'));
const activeTemplates = computed(() => props.templates.filter((t) => t.is_active === 1));

const groupedSections = computed(() => {
  const sections: Array<{ kind: EntryKind; title: string; subtitle: string }> = [
    { kind: 'base_expense', title: 'Gastos Base (Fijos / Esenciales)', subtitle: 'Servicios, mercado, hijos, universidad y transporte' },
    { kind: 'variable_expense', title: 'Gastos Variables / Fugas', subtitle: 'Domicilios, salidas y gustos con topes mensuales' },
    { kind: 'income', title: 'Ingresos del Hogar', subtitle: 'Sueldos, primas, cesantías y extras' },
    { kind: 'savings', title: 'Ahorros', subtitle: 'Abonos hacia bolsillos y patrimonio' },
  ];
  return sections.map((s) => ({
    ...s,
    items: activeCategories.value.filter((c) => c.kind === s.kind),
  }));
});

const tplSubOptions = computed(() =>
  props.subcategories.filter((s) => s.category_id === (tplCategoryId.value || baseCategories.value[0]?.id) && s.is_archived === 0)
);

function submitCategory() {
  if (newCatName.value.trim().length < 2) return;
  const budgetVal = parseCopInput(newCatBudget.value);
  emit('create-category', {
    name: newCatName.value.trim(),
    kind: newCatKind.value,
    color: newCatColor.value,
    monthly_budget_cop: budgetVal > 0 ? budgetVal : null,
  });
  newCatName.value = '';
  newCatBudget.value = '';
}

function submitSubcategory(catId: string) {
  const name = (subDraftName.value[catId] ?? '').trim();
  if (name.length < 2) return;
  const budgetVal = parseCopInput(subDraftBudget.value[catId] ?? '');
  emit('create-subcategory', {
    category_id: catId,
    name,
    monthly_budget_cop: budgetVal > 0 ? budgetVal : null,
  });
  subDraftName.value[catId] = '';
  subDraftBudget.value[catId] = '';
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
    <!-- Left 8 Cols: New Category + Grouped Categories -->
    <div class="xl:col-span-8 space-y-5">
      <section class="mf-card p-5 space-y-3">
        <div class="flex items-center gap-2">
          <FolderPlus class="w-4 h-4 text-[#FF692D]" />
          <h2 class="text-sm font-bold text-[#191C1F]">Nueva categoría</h2>
        </div>
        <form @submit.prevent="submitCategory" class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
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
          <div class="sm:col-span-2 flex gap-2">
            <input type="color" v-model="newCatColor" class="w-10 h-10 rounded-xl border border-[#E2E5EA] p-0.5 cursor-pointer bg-white" />
            <button
              type="submit"
              :disabled="props.busy"
              class="mf-btn-primary flex-1 px-3 py-2 rounded-xl text-xs font-bold"
            >
              Crear
            </button>
          </div>
        </form>
      </section>

      <section v-for="sec in groupedSections" :key="sec.kind" class="mf-card overflow-hidden">
        <div class="px-5 py-3.5 bg-[#F8F9FB] border-b border-[#EFEFF2]">
          <h3 class="text-sm font-bold text-[#191C1F]">{{ sec.title }}</h3>
          <p class="text-[11px] text-[#7A828E]">{{ sec.subtitle }}</p>
        </div>

        <div class="divide-y divide-[#EFEFF2]">
          <div v-for="cat in sec.items" :key="cat.id" class="p-4 sm:px-5 space-y-3 hover:bg-[#FAFBFD] transition-colors duration-150">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-2.5">
                <span class="w-3 h-3 rounded-full" :style="{ backgroundColor: cat.color }" />
                <span class="text-sm font-bold text-[#191C1F]">{{ cat.name }}</span>
              </div>
              <div class="flex items-center gap-2">
                <button
                  v-if="cat.kind === 'base_expense' || cat.kind === 'variable_expense'"
                  type="button"
                  @click="editCatBudget(cat)"
                  class="group inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#F8F9FB] border border-[#E2E5EA] hover:border-[#FF692D] hover:bg-[#FFF5F0] hover:text-[#D94E18] text-[#191C1F] tabular-nums transition-all duration-150 hover:shadow-2xs active:scale-[0.98]"
                >
                  <span>Tope: {{ cat.monthly_budget_cop ? formatCop(cat.monthly_budget_cop) : 'Sin tope' }}</span>
                  <Pencil class="w-3 h-3 text-[#9AA2AE] group-hover:text-[#FF692D] transition-colors" />
                </button>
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
                v-for="sub in props.subcategories.filter((s) => s.category_id === cat.id && s.is_archived === 0)"
                :key="sub.id"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-[#F6F7F9] hover:bg-white border border-[#E6E8EC] hover:border-[#CFD5DF] text-[#4A525D] transition-colors"
              >
                {{ sub.name }}
                <span v-if="sub.monthly_budget_cop" class="text-[10px] text-[#8A929E] tabular-nums">
                  ({{ formatCop(sub.monthly_budget_cop) }})
                </span>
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
