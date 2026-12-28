<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  CloudUpload,
  Download,
  FileSpreadsheet,
  Home,
  PiggyBank,
  RefreshCw,
  Shield,
  Upload,
  UserPlus,
} from 'lucide-vue-next';
import { formatCop } from '@shared/finance';
import type { DriveStatus, GoalsProgress, GoalsSetting, HouseholdUser } from '@shared/types';
import { useDialog } from '../composables/useDialog';
import { formatCopInput, parseCopInput } from '../lib/api';

const dialog = useDialog();

const props = defineProps<{
  goals: GoalsProgress;
  goalsSetting: GoalsSetting;
  householdUsers: HouseholdUser[];
  currentUser: HouseholdUser;
  driveStatus: DriveStatus;
  oauthConfigured: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'deposit-pocket', pocketId: string): void;
  (e: 'update-pocket-initial', pocketId: string, newInitial: number): void;
  (e: 'update-goals', payload: GoalsSetting): void;
  (e: 'add-user', payload: { email: string; display_name: string; role: 'admin' | 'member' }): void;
  (e: 'toggle-user', id: string, isActive: 0 | 1): void;
  (e: 'drive-sync'): void;
  (e: 'restore-json', payload: unknown): void;
}>();

const newUserEmail = ref('');
const newUserName = ref('');
const showOAuthGuide = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);

const chiaGoalInput = ref(formatCopInput(String(props.goalsSetting.chia_target_cop)));
const emergGoalInput = ref(formatCopInput(String(props.goalsSetting.emergency_target_cop)));
const monthlyTargetInput = ref(formatCopInput(String(props.goalsSetting.monthly_savings_target_cop)));

const callbackUrl = computed(() => `${window.location.origin}/api/auth/google/callback`);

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

function submitUser() {
  if (!newUserEmail.value.includes('@') || newUserName.value.trim().length < 2) return;
  emit('add-user', {
    email: newUserEmail.value.trim().toLowerCase(),
    display_name: newUserName.value.trim(),
    role: 'member',
  });
  newUserEmail.value = '';
  newUserName.value = '';
}

async function onRestoreFile(ev: Event) {
  const target = ev.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;
  const confirmed = await dialog.confirm({
    title: '¿Restaurar copia de seguridad?',
    description: 'Esta acción reemplazará todos los datos actuales de MesFlow por los registros guardados en este archivo.',
    highlight: file.name,
    highlightSub: `${Math.max(1, Math.round(file.size / 1024))} KB · Respaldo JSON`,
    confirmText: 'Sí, restaurar respaldo',
    tone: 'danger',
  });
  if (!confirmed) {
    target.value = '';
    return;
  }
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    emit('restore-json', parsed);
  } catch {
    await dialog.alert({
      title: 'Archivo no válido',
      description: 'El archivo seleccionado no es un respaldo JSON válido de MesFlow. Verifica que sea un archivo exportado desde aquí o desde tu Google Drive.',
      highlight: file.name,
      confirmText: 'Entendido',
      tone: 'danger',
    });
  } finally {
    target.value = '';
  }
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Sin respaldos aún';
  return new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
}
</script>

<template>
  <div class="space-y-6">
    <!-- Top Summary Strip -->
    <section class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="mf-card p-5">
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
      <div class="mf-card p-5">
        <div class="text-xs font-semibold text-[#6B7280] flex items-center gap-1.5">
          <PiggyBank class="w-4 h-4 text-[#FF692D]" /> Ahorro líquido acumulado
        </div>
        <div class="text-2xl font-extrabold tabular-nums text-[#191C1F] mt-1.5">
          {{ formatCop(props.goals.liquidSavingsCop) }}
        </div>
        <div class="text-xs text-[#7A828E] mt-1">CDTs, cuentas y cesantías</div>
      </div>
      <div class="mf-card p-5">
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
          class="mf-card p-5 flex flex-col justify-between gap-4"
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
              class="flex-1 py-2.5 rounded-xl bg-[#191C1F] hover:bg-slate-800 text-white text-xs font-bold transition"
            >
              + Abonar / Retirar
            </button>
            <button
              type="button"
              @click="editPocketInitial(p.id, p.name, p.initialBalanceCop)"
              class="px-3.5 py-2.5 rounded-xl bg-[#F8F9FB] border border-[#E2E5EA] hover:border-[#191C1F] text-[#4F5662] text-xs font-semibold transition"
            >
              Ajustar base
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Bottom 2-Column Split: Respaldos Drive + Hogar y Metas -->
    <section class="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <!-- Respaldos Eternos (Clean Monarch White Card) -->
      <div class="xl:col-span-6 mf-card p-5 sm:p-6 space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-[#FFF2EC] text-[#FF692D] flex items-center justify-center shrink-0">
              <CloudUpload class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-base font-bold text-[#191C1F]">Respaldos Eternos (Google Drive + Excel)</h3>
              <p class="text-xs text-[#7A828E]">
                Base SQL D1 en Cloudflare + copias abiertas en tu Drive para 5–10+ años.
              </p>
            </div>
          </div>
        </div>

        <div class="rounded-xl bg-[#F8F9FB] border border-[#EFEFF2] p-4 text-xs space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-[#6B7280]">Estado de Google Drive</span>
            <span class="font-bold" :class="props.driveStatus.connected ? 'text-emerald-700' : 'text-amber-700'">
              {{ props.driveStatus.connected ? `Conectado (${props.driveStatus.google_email})` : 'Pendiente por conectar' }}
            </span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-[#6B7280]">Último respaldo</span>
            <span class="font-semibold text-[#191C1F]">{{ formatDateTime(props.driveStatus.last_backup_at) }}</span>
          </div>
          <p v-if="props.driveStatus.last_backup_error" class="text-rose-600 pt-1">
            Aviso: {{ props.driveStatus.last_backup_error }}
          </p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            v-if="props.driveStatus.connected"
            type="button"
            :disabled="props.busy"
            @click="emit('drive-sync')"
            class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#FF692D] hover:bg-[#EA581C] text-white text-xs font-bold transition"
          >
            <RefreshCw class="w-4 h-4" /> Respaldar ahora en Drive
          </button>
          <a
            v-else-if="props.oauthConfigured"
            href="/api/auth/google/start?connect_drive=1"
            class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#FF692D] hover:bg-[#EA581C] text-white text-xs font-bold transition"
          >
            <CloudUpload class="w-4 h-4" /> Conectar Google Drive
          </a>
          <button
            v-else
            type="button"
            @click="showOAuthGuide = !showOAuthGuide"
            class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold"
          >
            <CloudUpload class="w-4 h-4" /> Cómo conectar Drive
          </button>

          <a
            href="/api/backup/export.csv"
            class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
          >
            <FileSpreadsheet class="w-4 h-4" /> Descargar Excel (.csv)
          </a>

          <a
            href="/api/backup/export.json"
            class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#F8F9FB] hover:bg-[#EFEFF2] border border-[#E2E5EA] text-[#191C1F] text-xs font-bold transition"
          >
            <Download class="w-4 h-4" /> Copia completa (.json)
          </a>

          <button
            v-if="props.currentUser.role === 'admin'"
            type="button"
            :disabled="props.busy"
            @click="fileInput?.click()"
            class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#F8F9FB] hover:bg-[#EFEFF2] border border-[#E2E5EA] text-[#4F5662] text-xs font-bold transition"
          >
            <Upload class="w-4 h-4" /> Restaurar copia (.json)
          </button>
          <input ref="fileInput" type="file" accept=".json,application/json" class="hidden" @change="onRestoreFile" />
        </div>

        <div v-if="showOAuthGuide" class="rounded-xl bg-[#F8F9FB] border border-[#E6E8EC] p-4 text-xs text-[#4F5662] space-y-1.5">
          <p class="font-bold text-[#191C1F]">URI de redirección configurada:</p>
          <code class="block text-[#D94E18] break-all">{{ callbackUrl }}</code>
        </div>
      </div>

      <!-- Hogar + Metas Edit -->
      <div class="xl:col-span-6 space-y-5">
        <!-- Miembros del Hogar -->
        <div class="mf-card p-5 space-y-3.5">
          <div class="flex items-center gap-2">
            <Shield class="w-4 h-4 text-emerald-600" />
            <div>
              <h3 class="text-sm font-bold text-[#191C1F]">Miembros autorizados del hogar</h3>
              <p class="text-[11px] text-[#7A828E]">Solo estos correos de Google pueden entrar a MesFlow.</p>
            </div>
          </div>

          <div class="divide-y divide-[#EFEFF2]">
            <div v-for="u in props.householdUsers" :key="u.id" class="py-2.5 flex items-center justify-between gap-2">
              <div>
                <div class="text-sm font-bold text-[#191C1F]">
                  {{ u.display_name }}
                  <span
                    class="ml-1.5 text-[10px] uppercase font-bold px-2 py-0.5 rounded-full"
                    :class="u.role === 'admin' ? 'bg-emerald-50 text-emerald-700' : 'bg-[#FFF2EC] text-[#D94E18]'"
                  >
                    {{ u.role === 'admin' ? 'Admin' : 'Miembro' }}
                  </span>
                </div>
                <div class="text-xs text-[#7A828E]">{{ u.email }}</div>
              </div>
              <button
                v-if="props.currentUser.role === 'admin' && u.id !== props.currentUser.id"
                type="button"
                @click="emit('toggle-user', u.id, u.is_active === 1 ? 0 : 1)"
                class="text-xs font-semibold px-3 py-1 rounded-lg border"
                :class="u.is_active === 1 ? 'border-rose-200 text-rose-600' : 'border-emerald-200 text-emerald-600'"
              >
                {{ u.is_active === 1 ? 'Desactivar' : 'Activar' }}
              </button>
            </div>
          </div>

          <form v-if="props.currentUser.role === 'admin'" @submit.prevent="submitUser" class="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[#EFEFF2]">
            <input
              type="text"
              v-model="newUserName"
              placeholder="Nombre (Laura)"
              class="sm:col-span-3 px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl"
            />
            <input
              type="email"
              v-model="newUserEmail"
              placeholder="correo@gmail.com"
              class="sm:col-span-6 px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl"
            />
            <button
              type="submit"
              :disabled="props.busy"
              class="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#191C1F] hover:bg-slate-800 text-white rounded-xl text-xs font-bold"
            >
              <UserPlus class="w-3.5 h-3.5" /> Autorizar
            </button>
          </form>
        </div>

        <!-- Metas Edit -->
        <div class="mf-card p-5 space-y-3">
          <h3 class="text-sm font-bold text-[#191C1F]">Ajustar metas 2027–2031</h3>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label class="block text-[11px] font-semibold text-[#7A828E] mb-1">Casa Chía (COP)</label>
              <input
                type="text"
                inputmode="numeric"
                :value="chiaGoalInput"
                @input="chiaGoalInput = formatCopInput(($event.target as HTMLInputElement).value)"
                class="w-full px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl tabular-nums font-bold"
              />
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-[#7A828E] mb-1">Emergencia (COP)</label>
              <input
                type="text"
                inputmode="numeric"
                :value="emergGoalInput"
                @input="emergGoalInput = formatCopInput(($event.target as HTMLInputElement).value)"
                class="w-full px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl tabular-nums font-bold"
              />
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-[#7A828E] mb-1">Ahorro mensual</label>
              <input
                type="text"
                inputmode="numeric"
                :value="monthlyTargetInput"
                @input="monthlyTargetInput = formatCopInput(($event.target as HTMLInputElement).value)"
                class="w-full px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl tabular-nums font-bold"
              />
            </div>
          </div>
          <button
            type="button"
            :disabled="props.busy"
            @click="saveGoals"
            class="px-4 py-2 rounded-xl bg-[#191C1F] hover:bg-slate-800 text-white text-xs font-bold"
          >
            Guardar metas
          </button>
        </div>
      </div>
    </section>
  </div>
</template>
