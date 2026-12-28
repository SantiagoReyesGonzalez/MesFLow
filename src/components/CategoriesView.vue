<script setup lang="ts">
import { computed, ref } from 'vue';
import { Archive, FolderPlus, Plus, Repeat, Trash2 } from 'lucide-vue-next';
import { formatCop } from '@shared/finance';
import type { Category, EntryKind, RecurringTemplate, Subcategory } from '@shared/types';
import { formatCopInput, parseCopInput } from '../lib/api';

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
const newCatColor = ref('#3b82f6');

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

const tplSubOptions = computed(() =>
  props.subcategories.filter((s) => s.category_id === (tplCategoryId.value || baseCategories.value[0]?.id) && s.is_archived === 0)
);

function kindLabel(k: EntryKind): string {
  if (k === 'income') return 'Ingreso';
  if (k === 'base_expense') return 'Gasto Base';
  if (k === 'variable_expense') return 'Gasto Variable';
  return 'Ahorro';
}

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

function editCatBudget(cat: Category) {
  const input = window.prompt(
    `Nuevo tope mensual en COP para "${cat.name}" (deja vacío para sin tope):`,
    cat.monthly_budget_cop ? String(cat.monthly_budget_cop) : ''
  );
  if (input === null) return;
  const val = parseCopInput(input);
  emit('update-category', cat.id, { monthly_budget_cop: val > 0 ? val : null });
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
  <div class="space-y-5">
    <!-- New Category -->
    <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
      <div class="flex items-center gap-2">
        <FolderPlus class="w-4 h-4 text-emerald-600" />
        <h3 class="text-base font-bold text-slate-900">Agregar nueva categoría</h3>
      </div>
      <form @submit.prevent="submitCategory" class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <input
          type="text"
          v-model="newCatName"
          placeholder="Nombre (ej. Mascotas, Salud extra)"
          class="sm:col-span-4 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
        />
        <select v-model="newCatKind" class="sm:col-span-3 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl">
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
          class="sm:col-span-3 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
        />
        <div class="sm:col-span-2 flex gap-2">
          <input type="color" v-model="newCatColor" class="w-10 h-10 rounded-lg border border-slate-200 p-0.5 cursor-pointer" />
          <button
            type="submit"
            :disabled="props.busy"
            class="flex-1 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-bold"
          >
            Crear
          </button>
        </div>
      </form>
    </section>

    <!-- Categories & Subcategories -->
    <section class="space-y-3">
      <div
        v-for="cat in activeCategories"
        :key="cat.id"
        class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3"
      >
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            <span class="w-3 h-3 rounded-full" :style="{ backgroundColor: cat.color }" />
            <h4 class="text-sm font-bold text-slate-900">{{ cat.name }}</h4>
            <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {{ kindLabel(cat.kind) }}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <button
              v-if="cat.kind === 'base_expense' || cat.kind === 'variable_expense'"
              type="button"
              @click="editCatBudget(cat)"
              class="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 hover:border-slate-400 tabular-nums"
            >
              Tope: {{ cat.monthly_budget_cop ? formatCop(cat.monthly_budget_cop) : 'Sin tope' }}
            </button>
            <button
              type="button"
              @click="emit('update-category', cat.id, { is_archived: 1 })"
              title="Archivar (conserva historial)"
              class="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
            >
              <Archive class="w-4 h-4" />
            </button>
          </div>
        </div>

        <div class="flex flex-wrap gap-1.5">
          <span
            v-for="sub in props.subcategories.filter((s) => s.category_id === cat.id && s.is_archived === 0)"
            :key="sub.id"
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-slate-50 border border-slate-200 text-slate-700"
          >
            {{ sub.name }}
            <span v-if="sub.monthly_budget_cop" class="text-[10px] text-slate-400 tabular-nums">
              ({{ formatCop(sub.monthly_budget_cop) }})
            </span>
            <button
              type="button"
              @click="emit('update-subcategory', sub.id, { is_archived: 1 })"
              class="text-slate-400 hover:text-rose-600"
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
            class="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
          />
          <input
            type="text"
            inputmode="numeric"
            :value="subDraftBudget[cat.id] ?? ''"
            @input="subDraftBudget[cat.id] = formatCopInput(($event.target as HTMLInputElement).value)"
            placeholder="Tope (opc.)"
            class="w-28 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
          />
          <button
            type="submit"
            :disabled="props.busy"
            class="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1"
          >
            <Plus class="w-3.5 h-3.5" /> Añadir
          </button>
        </form>
      </div>
    </section>

    <!-- Recurring Fixed Expense Templates -->
    <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
      <div class="flex items-center gap-2">
        <Repeat class="w-4 h-4 text-blue-600" />
        <div>
          <h3 class="text-base font-bold text-slate-900">Plantilla de Gastos Base Mensuales</h3>
          <p class="text-xs text-slate-500">Se generan automáticamente cada mes como Pendientes para marcarlos al pagar.</p>
        </div>
      </div>

      <div class="divide-y divide-slate-100">
        <div
          v-for="tpl in activeTemplates"
          :key="tpl.id"
          class="py-2 flex items-center justify-between gap-2 text-sm"
        >
          <div>
            <span class="font-semibold text-slate-900">{{ tpl.title }}</span>
            <span class="text-xs text-slate-500 ml-2">Día {{ tpl.due_day }}</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="font-bold tabular-nums text-slate-800">{{ formatCop(tpl.default_amount_cop) }}</span>
            <button
              type="button"
              @click="emit('delete-template', tpl.id)"
              class="p-1 text-slate-400 hover:text-rose-600"
              title="Desactivar"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <form @submit.prevent="submitTemplate" class="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-100">
        <input
          type="text"
          v-model="tplTitle"
          placeholder="Nuevo pago fijo (ej. Seguro salud)"
          class="sm:col-span-4 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
        />
        <select v-model="tplCategoryId" class="sm:col-span-3 px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg">
          <option v-for="c in baseCategories" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
        <select v-if="tplSubOptions.length > 0" v-model="tplSubcategoryId" class="sm:col-span-2 px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg">
          <option value="">(Sin sub)</option>
          <option v-for="s in tplSubOptions" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
        <input
          type="text"
          inputmode="numeric"
          :value="tplAmount"
          @input="tplAmount = formatCopInput(($event.target as HTMLInputElement).value)"
          placeholder="Valor COP"
          class="sm:col-span-2 px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
        />
        <button type="submit" :disabled="props.busy" class="sm:col-span-1 px-2 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold">
          +
        </button>
      </form>
    </section>
  </div>
</template>
