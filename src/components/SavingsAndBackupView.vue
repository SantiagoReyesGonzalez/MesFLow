<script setup lang="ts">
import { ref, watch } from 'vue';
import { Home, PiggyBank, Target } from 'lucide-vue-next';
import { formatCop } from '@shared/finance';
import type { GoalsProgress, GoalsSetting } from '@shared/types';
import { useDialog } from '../composables/useDialog';
import { formatCopInput, parseCopInput } from '../lib/api';

const dialog = useDialog();

const props = defineProps<{
  goals: GoalsProgress;
  goalsSetting: GoalsSetting;
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'deposit-pocket', pocketId: string): void;
  (e: 'update-pocket-initial', pocketId: string, newInitial: number): void;
  (e: 'update-goals', payload: GoalsSetting): void;
}>();

const chiaGoalInput = ref(formatCopInput(String(props.goalsSetting.chia_target_cop)));
const emergGoalInput = ref(formatCopInput(String(props.goalsSetting.emergency_target_cop)));
const monthlyTargetInput = ref(formatCopInput(String(props.goalsSetting.monthly_savings_target_cop)));

watch(
  () => props.goalsSetting,
  (g) => {
    chiaGoalInput.value = formatCopInput(String(g.chia_target_cop));
    emergGoalInput.value = formatCopInput(String(g.emergency_target_cop));
    monthlyTargetInput.value = formatCopInput(String(g.monthly_savings_target_cop));
  }
);

async function editPocketInitial(id: string, name: string, currentInitial: number) {
  const result = await dialog.promptAmount({
    title: `Valor base · ${name}`,
    subtitle: 'Ajusta el saldo inicial de arranque para este bolsillo o patrimonio.',
    label: 'Valor base inicial (COP)',
    initialAmount: currentInitial,
    placeholder: 'Ej. 93.730.000',
    helperText: 'Este monto se suma automáticamente a todos los abonos y retiros que registres en el bolsillo.',
    confirmText: 'Guardar valor base',
    allowEmpty: false,
  });
  if (result === undefined) return;
  emit('update-pocket-initial', id, result ?? 0);
}

function saveGoals() {
  emit('update-goals', {
    ...props.goalsSetting,
    chia_target_cop: Math.max(1, parseCopInput(chiaGoalInput.value)),
    emergency_target_cop: Math.max(1, parseCopInput(emergGoalInput.value)),
    monthly_savings_target_cop: parseCopInput(monthlyTargetInput.value),
  });
}
</script>

<template>
  <div class="space-y-6">
    <!-- Top Summary Strip -->
    <section class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="mf-card mf-card-hover p-5">
        <div class="text-xs font-semibold text-[#6B7280] flex items-center gap-1.5">
          <Home class="w-4 h-4 text-emerald-600" /> Patrimonio hacia Chía 2031
        </div>
        <div class="text-2xl font-extrabold tabular-nums text-[#191C1F] mt-1.5">
          {{ formatCop(props.goals.totalPatrimonyChiaCop) }}
        </div>
        <div class="text-xs text-emerald-700 font-semibold mt-1">
          {{ props.goals.chiaProgressPct }}% de {{ formatCop(props.goals.chiaTargetCop) }}
        </div>
      </div>
      <div class="mf-card mf-card-hover p-5">
        <div class="text-xs font-semibold text-[#6B7280] flex items-center gap-1.5">
          <PiggyBank class="w-4 h-4 text-[#FF692D]" /> Ahorro líquido acumulado
        </div>
        <div class="text-2xl font-extrabold tabular-nums text-[#191C1F] mt-1.5">
          {{ formatCop(props.goals.liquidSavingsCop) }}
        </div>
        <div class="text-xs text-[#7A828E] mt-1">CDTs, cuentas y cesantías</div>
      </div>
      <div class="mf-card mf-card-hover p-5">
        <div class="text-xs font-semibold text-[#6B7280]">Patrimonio inmueble (Soacha)</div>
        <div class="text-2xl font-extrabold tabular-nums text-[#191C1F] mt-1.5">
          {{ formatCop(props.goals.propertyEquityCop) }}
        </div>
        <div class="text-xs text-[#7A828E] mt-1">Valor neto estimado editable</div>
      </div>
    </section>

    <!-- Bolsillos Grid -->
    <section class="space-y-3">
      <h2 class="text-base font-bold text-[#191C1F]">Bolsillos de ahorro y patrimonio</h2>
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <div
          v-for="p in props.goals.pockets.filter((x) => !x.isArchived)"
          :key="p.id"
          class="mf-card mf-card-hover p-5 flex flex-col justify-between gap-4"
        >
          <div class="space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <span
                class="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full"
                :class="p.isPropertyEquity ? 'bg-indigo-50 text-indigo-700' : 'bg-emerald-50 text-emerald-700'"
              >
                {{ p.isPropertyEquity ? 'Inmueble' : 'Ahorro líquido' }}
              </span>
              <span class="text-xs font-extrabold tabular-nums text-[#606770]">{{ p.progressPct }}%</span>
            </div>

            <h3 class="text-sm font-bold text-[#191C1F]">{{ p.name }}</h3>
            <div class="text-2xl font-extrabold tabular-nums text-[#191C1F]">{{ formatCop(p.currentBalanceCop) }}</div>

            <div class="h-2 bg-[#EFEFF2] rounded-full overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                :class="p.isPropertyEquity ? 'bg-indigo-600' : 'bg-emerald-500'"
                :style="{ width: `${Math.min(100, p.progressPct)}%` }"
              />
            </div>

            <div class="text-[11px] text-[#7A828E]">
              Meta bolsillo: <strong class="tabular-nums text-[#4F5662]">{{ formatCop(p.targetAmountCop) }}</strong>
            </div>
            <p v-if="p.notes" class="text-[11px] text-[#7A828E] leading-relaxed">{{ p.notes }}</p>
          </div>

          <div class="flex gap-2 pt-1">
            <button
              v-if="!p.isPropertyEquity"
              type="button"
              @click="emit('deposit-pocket', p.id)"
              class="mf-btn-dark flex-1 py-2.5 rounded-xl text-xs font-bold"
            >
              + Abonar / Retirar
            </button>
            <button
              type="button"
              @click="editPocketInitial(p.id, p.name, p.initialBalanceCop)"
              class="mf-btn-secondary px-3.5 py-2.5 rounded-xl text-xs font-semibold"
            >
              Ajustar base
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Ajustar Metas 2027-2031 -->
    <section class="mf-card p-5 sm:p-6 space-y-4">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-[#FFF2EC] text-[#FF692D] flex items-center justify-center shrink-0">
          <Target class="w-4 h-4" />
        </div>
        <div>
          <h3 class="text-sm font-bold text-[#191C1F]">Ajustar metas 2027–2031</h3>
          <p class="text-xs text-[#7A828E]">Edita tus montos objetivo para el plan sin deudas hacia Chía.</p>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-[11px] font-semibold text-[#7A828E] mb-1">Casa Chía (COP)</label>
          <input
            type="text"
            inputmode="numeric"
            :value="chiaGoalInput"
            @input="chiaGoalInput = formatCopInput(($event.target as HTMLInputElement).value)"
            class="w-full px-3 py-2.5 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl tabular-nums font-bold focus:outline-none focus:bg-white focus:border-[#FF692D]"
          />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-[#7A828E] mb-1">Fondo de Emergencia (COP)</label>
          <input
            type="text"
            inputmode="numeric"
            :value="emergGoalInput"
            @input="emergGoalInput = formatCopInput(($event.target as HTMLInputElement).value)"
            class="w-full px-3 py-2.5 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl tabular-nums font-bold focus:outline-none focus:bg-white focus:border-[#FF692D]"
          />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-[#7A828E] mb-1">Meta ahorro mensual (COP)</label>
          <input
            type="text"
            inputmode="numeric"
            :value="monthlyTargetInput"
            @input="monthlyTargetInput = formatCopInput(($event.target as HTMLInputElement).value)"
            class="w-full px-3 py-2.5 text-sm bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl tabular-nums font-bold focus:outline-none focus:bg-white focus:border-[#FF692D]"
          />
        </div>
      </div>

      <div>
        <button
          type="button"
          :disabled="props.busy"
          @click="saveGoals"
          class="mf-btn-dark px-5 py-2.5 rounded-xl text-xs font-bold"
        >
          Guardar metas
        </button>
      </div>
    </section>
  </div>
</template>
