<script setup lang="ts">
import { computed, ref } from 'vue';
import { Pencil, Plus, Search, Trash2 } from 'lucide-vue-next';
import { formatCop } from '@shared/finance';
import type { Category, EntryKind, SavingsPocket, Subcategory, TransactionRecord } from '@shared/types';
import { useDialog } from '../composables/useDialog';

const dialog = useDialog();

const props = defineProps<{
  transactions: TransactionRecord[];
  categories: Category[];
  subcategories: Subcategory[];
  pockets: SavingsPocket[];
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'new-entry'): void;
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

// Group transactions by tx_date descending (Monarch timeline style)
const groupedByDate = computed(() => {
  const groups = new Map<string, TransactionRecord[]>();
  for (const tx of filtered.value) {
    const arr = groups.get(tx.tx_date) ?? [];
    arr.push(tx);
    groups.set(tx.tx_date, arr);
  }
  return Array.from(groups.entries()).map(([date, items]) => ({ date, items }));
});

const filteredTotal = computed(() =>
  filtered.value.reduce((acc, tx) => {
    if (tx.kind === 'income') return acc + tx.amount_cop;
    if (tx.kind === 'savings') return acc + tx.amount_cop * tx.pocket_direction;
    return acc - tx.amount_cop;
  }, 0)
);

function kindBadge(kind: EntryKind) {
  if (kind === 'income') return { label: 'Ingreso', cls: 'bg-emerald-50 text-emerald-700', sign: '+' };
  if (kind === 'base_expense') return { label: 'Base', cls: 'bg-slate-100 text-slate-700', sign: '-' };
  if (kind === 'variable_expense') return { label: 'Variable', cls: 'bg-[#FFF2EC] text-[#D94E18]', sign: '-' };
  return { label: 'Ahorro', cls: 'bg-teal-50 text-teal-700', sign: '' };
}

async function confirmDelete(tx: TransactionRecord) {
  const catName = catMap.value.get(tx.category_id)?.name ?? 'Movimiento';
  const label = tx.description || catName;
  const ok = await dialog.confirm({
    title: '¿Eliminar este movimiento?',
    description: 'Se eliminará del historial y se recalcularán automáticamente los totales y presupuestos del mes.',
    highlight: `${label} · ${formatCop(tx.amount_cop)}`,
    highlightSub: `${tx.tx_date} · ${catName} · Registró ${tx.registered_by_name}`,
    confirmText: 'Sí, eliminar',
    tone: 'danger',
  });
  if (ok) {
    emit('delete', tx.id);
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Monarch Filter Toolbar -->
    <div class="mf-card p-4 space-y-3">
      <div class="flex flex-wrap items-center gap-3">
        <div class="relative flex-1 min-w-[220px]">
          <Search class="w-4 h-4 text-[#9AA2AE] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            v-model="query"
            placeholder="Buscar por nota, categoría o subcategoría..."
            class="w-full pl-10 pr-3.5 py-2 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D]"
          />
        </div>

        <select
          v-if="authors.length > 1"
          v-model="filterAuthor"
          class="px-3 py-2 rounded-xl text-xs font-semibold bg-[#F8F9FB] border border-[#E2E5EA] text-[#4F5662]"
        >
          <option value="all">Todos (Santiago y Laura)</option>
          <option v-for="a in authors" :key="a" :value="a">{{ a }}</option>
        </select>

        <button
          type="button"
          @click="emit('new-entry')"
          class="group mf-btn-primary hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold"
        >
          <Plus class="w-4 h-4 transition-transform duration-200 group-hover:rotate-90" /> Agregar
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="opt in [
              { v: 'all', l: 'Todos' },
              { v: 'variable_expense', l: 'Variables' },
              { v: 'base_expense', l: 'Gastos Base' },
              { v: 'income', l: 'Ingresos' },
              { v: 'savings', l: 'Ahorros' },
            ]"
            :key="opt.v"
            type="button"
            @click="filterKind = opt.v as 'all' | EntryKind"
            class="px-3 py-1 rounded-full text-xs font-semibold border transition-all duration-150 active:scale-95"
            :class="
              filterKind === opt.v
                ? 'bg-[#191C1F] text-white border-[#191C1F] shadow-xs'
                : 'bg-white text-[#5A626E] border-[#E2E5EA] hover:border-[#9AA2AE] hover:text-[#191C1F] hover:bg-[#F8F9FB]'
            "
          >
            {{ opt.l }}
          </button>
        </div>

        <div class="text-xs text-[#6B7280] tabular-nums">
          {{ filtered.length }} movimiento{{ filtered.length === 1 ? '' : 's' }}
          <span v-if="filtered.length > 0">
            · Neto: <strong class="text-[#191C1F]">{{ formatCop(filteredTotal) }}</strong>
          </span>
        </div>
      </div>
    </div>

    <!-- Grouped Transaction List -->
    <div v-if="groupedByDate.length === 0" class="mf-card p-10 text-center space-y-3">
      <p class="text-sm font-semibold text-[#191C1F]">No hay movimientos en este mes todavía</p>
      <p class="text-xs text-[#7A828E]">Registra tu primer ingreso o gasto para ver el flujo en tiempo real.</p>
      <button
        type="button"
        @click="emit('new-entry')"
        class="group mf-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold"
      >
        <Plus class="w-4 h-4 transition-transform duration-200 group-hover:rotate-90" /> Registrar movimiento
      </button>
    </div>

    <div v-else class="space-y-4">
      <section v-for="group in groupedByDate" :key="group.date" class="mf-card overflow-hidden">
        <div class="px-5 py-2.5 bg-[#F8F9FB] border-b border-[#EFEFF2] text-xs font-bold text-[#606770]">
          {{ group.date }}
        </div>
        <div class="divide-y divide-[#EFEFF2]">
          <div
            v-for="tx in group.items"
            :key="tx.id"
            class="group px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F7F8FA] transition-colors duration-150"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span
                class="w-2.5 h-2.5 rounded-full shrink-0"
                :style="{ backgroundColor: catMap.get(tx.category_id)?.color ?? '#94a3b8' }"
              />
              <div class="min-w-0 space-y-0.5">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-semibold text-[#191C1F] truncate">
                    {{ tx.description || catMap.get(tx.category_id)?.name || 'Movimiento' }}
                  </span>
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-full" :class="kindBadge(tx.kind).cls">
                    {{ kindBadge(tx.kind).label }}
                  </span>
                </div>
                <div class="text-xs text-[#7A828E] flex items-center gap-1.5 flex-wrap">
                  <span>{{ catMap.get(tx.category_id)?.name }}</span>
                  <template v-if="tx.subcategory_id && subMap.get(tx.subcategory_id)">
                    <span>/ {{ subMap.get(tx.subcategory_id)?.name }}</span>
                  </template>
                  <template v-if="tx.kind === 'savings' && tx.pocket_id && pockMap.get(tx.pocket_id)">
                    <span>→ {{ pockMap.get(tx.pocket_id)?.name }}</span>
                  </template>
                  <span v-if="tx.payment_method">· {{ tx.payment_method }}</span>
                  <span class="px-1.5 py-0.5 rounded bg-[#F3F4F6] text-[#5A626E] text-[10px] font-semibold">
                    {{ tx.registered_by_name }}
                  </span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <span
                class="text-sm font-extrabold tabular-nums"
                :class="
                  tx.kind === 'income'
                    ? 'text-emerald-600'
                    : tx.kind === 'savings'
                      ? tx.pocket_direction === 1
                        ? 'text-teal-700'
                        : 'text-rose-600'
                      : 'text-[#191C1F]'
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
                class="p-1.5 text-[#9AA2AE] hover:text-[#191C1F] hover:bg-white hover:shadow-xs border border-transparent hover:border-[#E2E5EA] rounded-lg transition-all duration-150 active:scale-95"
                title="Editar"
              >
                <Pencil class="w-4 h-4" />
              </button>
              <button
                type="button"
                :disabled="props.busy"
                @click="confirmDelete(tx)"
                class="p-1.5 text-[#9AA2AE] hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg transition-all duration-150 active:scale-95"
                title="Eliminar"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
