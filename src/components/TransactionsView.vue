<script setup lang="ts">
import { computed, ref } from 'vue';
import { Pencil, Search, Trash2 } from 'lucide-vue-next';
import { formatCop } from '@shared/finance';
import type { Category, EntryKind, SavingsPocket, Subcategory, TransactionRecord } from '@shared/types';

const props = defineProps<{
  transactions: TransactionRecord[];
  categories: Category[];
  subcategories: Subcategory[];
  pockets: SavingsPocket[];
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'edit', tx: TransactionRecord): void;
  (e: 'delete', id: string): void;
}>();

const filterKind = ref<'all' | EntryKind>('all');
const filterAuthor = ref<string>('all');
const query = ref('');

const catMap = computed(() => new Map(props.categories.map((c) => [c.id, c])));
const subMap = computed(() => new Map(props.subcategories.map((s) => [s.id, s])));
const pockMap = computed(() => new Map(props.pockets.map((p) => [p.id, p])));

const authors = computed(() =>
  Array.from(new Set(props.transactions.map((t) => t.registered_by_name))).sort()
);

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  return props.transactions.filter((tx) => {
    if (filterKind.value !== 'all' && tx.kind !== filterKind.value) return false;
    if (filterAuthor.value !== 'all' && tx.registered_by_name !== filterAuthor.value) return false;
    if (q) {
      const catName = catMap.value.get(tx.category_id)?.name.toLowerCase() ?? '';
      const subName = tx.subcategory_id ? (subMap.value.get(tx.subcategory_id)?.name.toLowerCase() ?? '') : '';
      const desc = tx.description.toLowerCase();
      if (!catName.includes(q) && !subName.includes(q) && !desc.includes(q)) return false;
    }
    return true;
  });
});

function kindBadge(kind: EntryKind) {
  if (kind === 'income') return { label: 'Ingreso', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', sign: '+' };
  if (kind === 'base_expense') return { label: 'Base', cls: 'bg-blue-50 text-blue-700 border-blue-200', sign: '-' };
  if (kind === 'variable_expense') return { label: 'Variable', cls: 'bg-amber-50 text-amber-800 border-amber-200', sign: '-' };
  return { label: 'Ahorro', cls: 'bg-teal-50 text-teal-700 border-teal-200', sign: '' };
}

function confirmDelete(tx: TransactionRecord) {
  if (window.confirm(`¿Eliminar "${tx.description || catMap.value.get(tx.category_id)?.name || 'este movimiento'}" por ${formatCop(tx.amount_cop)}?`)) {
    emit('delete', tx.id);
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Filters -->
    <div class="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-2.5">
      <div class="relative">
        <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          v-model="query"
          placeholder="Buscar por nota, categoría o subcategoría..."
          class="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="opt in [
            { v: 'all', l: 'Todos' },
            { v: 'variable_expense', l: 'Variables' },
            { v: 'base_expense', l: 'Base' },
            { v: 'income', l: 'Ingresos' },
            { v: 'savings', l: 'Ahorros' },
          ]"
          :key="opt.v"
          type="button"
          @click="filterKind = opt.v as 'all' | EntryKind"
          class="px-3 py-1 rounded-full text-xs font-semibold border transition"
          :class="filterKind === opt.v ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'"
        >
          {{ opt.l }}
        </button>

        <select
          v-if="authors.length > 1"
          v-model="filterAuthor"
          class="ml-auto px-2.5 py-1 rounded-full text-xs font-medium bg-slate-50 border border-slate-200"
        >
          <option value="all">Ambos</option>
          <option v-for="a in authors" :key="a" :value="a">{{ a }}</option>
        </select>
      </div>
    </div>

    <!-- List -->
    <div class="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 shadow-xs overflow-hidden">
      <div v-if="filtered.length === 0" class="p-8 text-center text-sm text-slate-500">
        No hay movimientos que coincidan con los filtros en este mes.
      </div>

      <div
        v-for="tx in filtered"
        :key="tx.id"
        class="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition"
      >
        <div class="min-w-0 space-y-0.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border" :class="kindBadge(tx.kind).cls">
              {{ kindBadge(tx.kind).label }}
            </span>
            <span class="text-sm font-bold text-slate-900 truncate">
              {{ tx.description || catMap.get(tx.category_id)?.name || 'Movimiento' }}
            </span>
          </div>
          <div class="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
            <span>{{ tx.tx_date }}</span>
            <span>·</span>
            <span>{{ catMap.get(tx.category_id)?.name }}</span>
            <template v-if="tx.subcategory_id && subMap.get(tx.subcategory_id)">
              <span>/ {{ subMap.get(tx.subcategory_id)?.name }}</span>
            </template>
            <template v-if="tx.kind === 'savings' && tx.pocket_id && pockMap.get(tx.pocket_id)">
              <span>→ {{ pockMap.get(tx.pocket_id)?.name }}</span>
            </template>
            <span class="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
              {{ tx.registered_by_name }}
            </span>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <span
            class="text-sm font-extrabold tabular-nums"
            :class="
              tx.kind === 'income'
                ? 'text-emerald-600'
                : tx.kind === 'savings'
                  ? tx.pocket_direction === 1
                    ? 'text-teal-700'
                    : 'text-rose-600'
                  : 'text-slate-900'
            "
          >
            {{
              tx.kind === 'savings'
                ? (tx.pocket_direction === 1 ? '+' : '-') + formatCop(tx.amount_cop)
                : kindBadge(tx.kind).sign + formatCop(tx.amount_cop)
            }}
          </span>
          <button
            type="button"
            @click="emit('edit', tx)"
            class="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            title="Editar"
          >
            <Pencil class="w-4 h-4" />
          </button>
          <button
            type="button"
            :disabled="props.busy"
            @click="confirmDelete(tx)"
            class="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
            title="Eliminar"
          >
            <Trash2 class="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
