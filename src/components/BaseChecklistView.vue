<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
  X,
} from 'lucide-vue-next';
import { currentBogotaDate, formatCop, formatPeriodLabel } from '@shared/finance';
import {
  PAYMENT_METHODS,
  type Category,
  type ChecklistItem,
  type RecurringTemplate,
  type Subcategory,
} from '@shared/types';
import { useDialog } from '../composables/useDialog';
import { formatCopInput, parseCopInput } from '../lib/api';

const dialog = useDialog();

const props = defineProps<{
  periodYm: string;
  checklist: ChecklistItem[];
  categories: Category[];
  subcategories: Subcategory[];
  templates: RecurringTemplate[];
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'pay', id: string, payload: { amount_cop: number; tx_date: string; payment_method: string; description: string }): void;
  (e: 'reopen', id: string): void;
  (e: 'skip', id: string): void;
  (e: 'create-template', payload: {
    category_id: string;
    subcategory_id: string | null;
    title: string;
    default_amount_cop: number;
    due_day: number;
    default_paid_by: string;
  }): void;
  (e: 'update-template', id: string, payload: {
    category_id: string;
    subcategory_id: string | null;
    title: string;
    default_amount_cop: number;
    due_day: number;
    default_paid_by: string;
  }): void;
  (e: 'delete-template', id: string): void;
}>();

const pendingItems = computed(() => props.checklist.filter((i) => i.status === 'pending'));
const paidItems = computed(() => props.checklist.filter((i) => i.status === 'paid'));
const skippedItems = computed(() => props.checklist.filter((i) => i.status === 'skipped'));

const pendingTotal = computed(() => pendingItems.value.reduce((acc, i) => acc + i.expected_amount_cop, 0));
const paidTotal = computed(() => paidItems.value.reduce((acc, i) => acc + (i.paid_amount_cop ?? i.expected_amount_cop), 0));
const totalFixed = computed(() => pendingTotal.value + paidTotal.value);

const baseCategories = computed(() =>
  props.categories.filter((c) => c.kind === 'base_expense' && c.is_archived === 0)
);
const templateMap = computed(() => new Map(props.templates.map((t) => [t.id, t])));

// Pay modal state
const payingItem = ref<ChecklistItem | null>(null);
const amountText = ref('');
const payDate = ref(currentBogotaDate());
const payMethod = ref('Banco');
const payNote = ref('');

// Create / Edit recurring base bill modal state
const tplModalOpen = ref(false);
const editingTemplateId = ref<string | null>(null);
const tplTitle = ref('');
const tplAmountText = ref('');
const tplDueDay = ref(10);
const tplCategoryId = ref('');
const tplSubcategoryId = ref('');
const tplPaidBy = ref('Hogar');
const tplError = ref('');

const tplSubOptions = computed(() =>
  props.subcategories.filter((s) => s.category_id === tplCategoryId.value && s.is_archived === 0)
);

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

function openCreateBaseModal() {
  editingTemplateId.value = null;
  tplTitle.value = '';
  tplAmountText.value = '';
  tplDueDay.value = 10;
  tplCategoryId.value = baseCategories.value[0]?.id ?? '';
  tplSubcategoryId.value = '';
  tplPaidBy.value = 'Hogar';
  tplError.value = '';
  tplModalOpen.value = true;
}

function openEditBaseModal(item: ChecklistItem) {
  const tpl = templateMap.value.get(item.template_id);
  editingTemplateId.value = item.template_id;
  tplTitle.value = tpl?.title ?? item.title ?? '';
  tplAmountText.value = formatCopInput(String(tpl?.default_amount_cop ?? item.expected_amount_cop));
  tplDueDay.value = tpl?.due_day ?? item.due_day ?? 10;
  tplCategoryId.value = tpl?.category_id ?? item.category_id ?? baseCategories.value[0]?.id ?? '';
  tplSubcategoryId.value = tpl?.subcategory_id ?? item.subcategory_id ?? '';
  tplPaidBy.value = tpl?.default_paid_by ?? item.default_paid_by ?? 'Hogar';
  tplError.value = '';
  tplModalOpen.value = true;
}

function saveBaseTemplate() {
  const title = tplTitle.value.trim();
  const amount = parseCopInput(tplAmountText.value);
  if (title.length < 2) {
    tplError.value = 'Escribe un nombre para este gasto base.';
    return;
  }
  if (!tplCategoryId.value) {
    tplError.value = 'Selecciona una categoría.';
    return;
  }
  const payload = {
    category_id: tplCategoryId.value,
    subcategory_id: tplSubcategoryId.value || null,
    title,
    default_amount_cop: amount,
    due_day: Math.min(31, Math.max(1, Number(tplDueDay.value) || 1)),
    default_paid_by: tplPaidBy.value || 'Hogar',
  };
  if (editingTemplateId.value) {
    emit('update-template', editingTemplateId.value, payload);
  } else {
    emit('create-template', payload);
  }
  tplModalOpen.value = false;
}

async function confirmDeleteTemplate() {
  if (!editingTemplateId.value) return;
  const ok = await dialog.confirm({
    title: 'Eliminar gasto base recurrente',
    description: 'Se quitará de los recibos pendientes de este mes y no volverá a generarse. Los pagos ya realizados no se borran.',
    highlight: `${tplTitle.value} · ${formatCop(parseCopInput(tplAmountText.value))}`,
    confirmText: 'Sí, eliminar gasto base',
    tone: 'danger',
  });
  if (ok) {
    emit('delete-template', editingTemplateId.value);
    tplModalOpen.value = false;
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- 3 Clean Monarch KPI Cards -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="mf-card mf-card-hover p-5">
        <div class="text-xs font-semibold text-[#6B7280] flex items-center gap-1.5">
          <Clock class="w-4 h-4 text-amber-500" /> Por pagar ({{ pendingItems.length }})
        </div>
        <div class="text-2xl font-extrabold tabular-nums text-[#191C1F] mt-1.5">{{ formatCop(pendingTotal) }}</div>
      </div>
      <div class="mf-card mf-card-hover p-5">
        <div class="text-xs font-semibold text-[#6B7280] flex items-center gap-1.5">
          <CheckCircle2 class="w-4 h-4 text-emerald-600" /> Pagados ({{ paidItems.length }})
        </div>
        <div class="text-2xl font-extrabold tabular-nums text-emerald-600 mt-1.5">{{ formatCop(paidTotal) }}</div>
      </div>
      <div class="mf-card mf-card-hover p-5">
        <div class="text-xs font-semibold text-[#6B7280] flex items-center gap-1.5">
          <CalendarDays class="w-4 h-4 text-[#FF692D]" /> Total fijo del mes
        </div>
        <div class="text-2xl font-extrabold tabular-nums text-[#191C1F] mt-1.5">{{ formatCop(totalFixed) }}</div>
      </div>
    </div>

    <!-- Pending Recurring List -->
    <section class="mf-card overflow-hidden">
      <div class="px-5 py-4 border-b border-[#EFEFF2] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-[#191C1F]">
            Recibos y pagos base pendientes · {{ formatPeriodLabel(props.periodYm) }}
          </h2>
          <p class="text-xs text-[#7A828E] mt-0.5">Al marcar pagado puedes ajustar el valor exacto que llegó en el recibo.</p>
        </div>
        <button
          type="button"
          @click="openCreateBaseModal()"
          class="group mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold"
        >
          <Plus class="w-4 h-4 transition-transform duration-200 group-hover:rotate-90" />
          <span>Nuevo gasto base</span>
        </button>
      </div>

      <div v-if="pendingItems.length === 0" class="p-8 text-center text-sm font-semibold text-emerald-700 bg-emerald-50/40">
        Todos los gastos base de {{ formatPeriodLabel(props.periodYm) }} están pagados.
      </div>

      <div v-else class="divide-y divide-[#EFEFF2]">
        <div
          v-for="item in pendingItems"
          :key="item.id"
          class="group px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F7F8FA] transition-colors duration-150"
        >
          <div class="flex items-center gap-3.5 min-w-0">
            <div class="w-12 h-11 rounded-xl bg-[#F6F7F9] group-hover:bg-[#FFF2EC] border border-[#E6E8EC] group-hover:border-[#FFC5AD] flex flex-col items-center justify-center shrink-0 transition-colors duration-150">
              <span class="text-[9px] uppercase font-bold text-[#7A828E] group-hover:text-[#D94E18] leading-none transition-colors">Día</span>
              <span class="text-sm font-extrabold text-[#191C1F] group-hover:text-[#D94E18] tabular-nums leading-tight transition-colors">{{ item.due_day }}</span>
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold text-[#191C1F] truncate">{{ item.title }}</div>
              <div class="text-xs text-[#7A828E]">
                Responsable sugerido: {{ item.default_paid_by }}
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2 sm:gap-2.5">
            <div class="text-right mr-1">
              <div class="text-sm font-extrabold tabular-nums text-[#191C1F]">{{ formatCop(item.expected_amount_cop) }}</div>
              <div class="text-[10px] font-semibold text-amber-700">Pendiente</div>
            </div>
            <button
              type="button"
              :disabled="props.busy"
              @click="openEditBaseModal(item)"
              title="Editar valor o día de pago"
              class="mf-btn-secondary p-2 rounded-xl"
            >
              <Pencil class="w-4 h-4" />
            </button>
            <button
              type="button"
              :disabled="props.busy"
              @click="emit('skip', item.id)"
              title="Omitir este mes"
              class="mf-btn-secondary p-2 rounded-xl"
            >
              <SkipForward class="w-4 h-4" />
            </button>
            <button
              type="button"
              :disabled="props.busy"
              @click="openPayModal(item)"
              class="mf-btn-dark px-4 py-2 rounded-xl text-xs font-bold"
            >
              Marcar pagado
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Paid List -->
    <section v-if="paidItems.length > 0" class="mf-card overflow-hidden">
      <div class="px-5 py-3.5 border-b border-[#EFEFF2]">
        <h3 class="text-sm font-bold text-[#191C1F]">Pagados este mes ({{ paidItems.length }})</h3>
      </div>
      <div class="divide-y divide-[#EFEFF2]">
        <div
          v-for="item in paidItems"
          :key="item.id"
          class="px-5 py-3 flex items-center justify-between gap-3"
        >
          <div class="flex items-center gap-3 min-w-0">
            <CheckCircle2 class="w-5 h-5 text-emerald-600 shrink-0" />
            <div class="min-w-0">
              <div class="text-sm font-semibold text-[#191C1F] truncate">{{ item.title }}</div>
              <div class="text-xs text-[#7A828E]">{{ item.paid_date }} · Registró {{ item.paid_by_name }}</div>
            </div>
          </div>
          <div class="flex items-center gap-2.5 shrink-0">
            <span class="text-sm font-extrabold tabular-nums text-emerald-700">
              {{ formatCop(item.paid_amount_cop ?? item.expected_amount_cop) }}
            </span>
            <button
              type="button"
              :disabled="props.busy"
              @click="emit('reopen', item.id)"
              title="Volver a pendiente"
              class="p-1.5 rounded-lg border border-[#E6E8EC] text-[#7A828E] hover:text-rose-600 hover:border-rose-200"
            >
              <RotateCcw class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Skipped -->
    <section v-if="skippedItems.length > 0" class="mf-card p-4 space-y-2">
      <h3 class="text-xs font-bold uppercase tracking-wider text-[#7A828E]">Omitidos este mes</h3>
      <div
        v-for="item in skippedItems"
        :key="item.id"
        class="flex items-center justify-between text-xs text-[#606770] py-1"
      >
        <span>{{ item.title }}</span>
        <button type="button" :disabled="props.busy" @click="emit('reopen', item.id)" class="font-bold text-[#FF692D] hover:underline">
          Reactivar
        </button>
      </div>
    </section>

    <!-- Pay Modal -->
    <div v-if="payingItem" @click.self="payingItem = null" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#191C1F]/45 backdrop-blur-xs p-0 sm:p-4">
      <div class="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-[#E6E8EC] p-6 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-bold text-[#191C1F]">Pagar: {{ payingItem.title }}</h3>
            <p class="text-xs text-[#7A828E]">Confirma el valor exacto del recibo</p>
          </div>
          <button type="button" @click="payingItem = null" class="p-1.5 text-[#7A828E] hover:text-[#191C1F] rounded-lg">
            <X class="w-5 h-5" />
          </button>
        </div>
        <div>
          <label class="block text-xs font-semibold text-[#606770] mb-1">Valor pagado (COP)</label>
          <input
            type="text"
            inputmode="numeric"
            :value="amountText"
            @input="amountText = formatCopInput(($event.target as HTMLInputElement).value)"
            class="w-full px-3.5 py-3 text-2xl font-extrabold tabular-nums bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D]"
          />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-[#606770] mb-1">Fecha</label>
            <input type="date" v-model="payDate" class="w-full px-3 py-2 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-[#606770] mb-1">Medio</label>
            <select v-model="payMethod" class="w-full px-3 py-2 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl">
              <option v-for="m in PAYMENT_METHODS" :key="m" :value="m">{{ m }}</option>
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs font-semibold text-[#606770] mb-1">Nota</label>
          <input type="text" v-model="payNote" class="w-full px-3 py-2 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl" />
        </div>
        <button
          type="button"
          :disabled="props.busy"
          @click="confirmPay"
          class="mf-btn-primary w-full py-3.5 rounded-xl font-bold text-sm"
        >
          Confirmar pago y registrar
        </button>
      </div>
    </div>

    <!-- Create / Edit Recurring Base Bill Modal -->
    <div v-if="tplModalOpen" @click.self="tplModalOpen = false" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#191C1F]/45 backdrop-blur-xs p-0 sm:p-4">
      <div class="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-[#E6E8EC] p-6 space-y-4 shadow-2xl">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-bold text-[#191C1F]">
              {{ editingTemplateId ? 'Editar gasto base mensual' : 'Nuevo gasto base mensual' }}
            </h3>
            <p class="text-xs text-[#7A828E]">Se incluirá automáticamente todos los meses desde Enero 2027.</p>
          </div>
          <button type="button" @click="tplModalOpen = false" class="p-1.5 text-[#7A828E] hover:text-[#191C1F] rounded-lg">
            <X class="w-5 h-5" />
          </button>
        </div>

        <form @submit.prevent="saveBaseTemplate" class="space-y-3.5">
          <div>
            <label class="block text-xs font-semibold text-[#606770] mb-1">Nombre del pago fijo</label>
            <input
              type="text"
              v-model="tplTitle"
              placeholder="Ej. GPS carro, Seguro, Plan celular..."
              class="w-full px-3.5 py-2.5 text-sm font-semibold bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D]"
            />
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-[#606770] mb-1">Valor mensual (COP)</label>
              <input
                type="text"
                inputmode="numeric"
                :value="tplAmountText"
                @input="tplAmountText = formatCopInput(($event.target as HTMLInputElement).value)"
                placeholder="45.000"
                class="w-full px-3.5 py-2.5 text-base font-extrabold tabular-nums bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D]"
              />
            </div>
            <div>
              <label class="block text-xs font-semibold text-[#606770] mb-1">Día del mes (1–31)</label>
              <input
                type="number"
                min="1"
                max="31"
                v-model.number="tplDueDay"
                class="w-full px-3.5 py-2.5 text-base font-extrabold tabular-nums bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D]"
              />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-[#606770] mb-1">Categoría</label>
              <select
                v-model="tplCategoryId"
                class="w-full px-3 py-2 text-xs font-semibold bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl"
              >
                <option v-for="c in baseCategories" :key="c.id" :value="c.id">{{ c.name }}</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[#606770] mb-1">Responsable</label>
              <select
                v-model="tplPaidBy"
                class="w-full px-3 py-2 text-xs font-semibold bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl"
              >
                <option value="Hogar">Hogar</option>
                <option value="Santiago">Santiago</option>
                <option value="Laura">Laura</option>
              </select>
            </div>
          </div>

          <div v-if="tplSubOptions.length > 0">
            <label class="block text-xs font-semibold text-[#606770] mb-1">Subcategoría (opcional)</label>
            <select
              v-model="tplSubcategoryId"
              class="w-full px-3 py-2 text-xs font-semibold bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl"
            >
              <option value="">(Sin subcategoría)</option>
              <option v-for="s in tplSubOptions" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </div>

          <p v-if="tplError" class="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
            {{ tplError }}
          </p>

          <div class="flex items-center justify-between gap-2 pt-2 border-t border-[#EFEFF2]">
            <button
              v-if="editingTemplateId"
              type="button"
              :disabled="props.busy"
              @click="confirmDeleteTemplate"
              class="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition"
            >
              <Trash2 class="w-3.5 h-3.5" /> Eliminar
            </button>
            <div v-else />

            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="tplModalOpen = false"
                class="mf-btn-secondary px-4 py-2.5 rounded-xl text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                :disabled="props.busy"
                class="mf-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold"
              >
                {{ editingTemplateId ? 'Guardar cambios' : 'Agregar gasto base' }}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
