<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  CloudUpload,
  Download,
  FileSpreadsheet,
  PiggyBank,
  RefreshCw,
  Shield,
  Upload,
  UserPlus,
} from 'lucide-vue-next';
import { formatCop } from '@shared/finance';
import type { DriveStatus, GoalsProgress, GoalsSetting, HouseholdUser } from '@shared/types';
import { formatCopInput, parseCopInput } from '../lib/api';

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

function editPocketInitial(id: string, name: string, currentInitial: number) {
  const input = window.prompt(
    `Valor base inicial en COP para "${name}":`,
    String(currentInitial)
  );
  if (input === null) return;
  emit('update-pocket-initial', id, parseCopInput(input));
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
  if (!window.confirm('Restaurar reemplazará los datos actuales por los del archivo. ¿Deseas continuar?')) {
    target.value = '';
    return;
  }
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    emit('restore-json', parsed);
  } catch {
    window.alert('El archivo seleccionado no es un respaldo JSON válido de MesFlow.');
  } finally {
    target.value = '';
  }
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Sin respaldos aún';
  const d = new Date(iso);
  return d.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
}
</script>

<template>
  <div class="space-y-5">
    <!-- Bolsillos de Ahorro -->
    <section class="space-y-3">
      <div class="flex items-center gap-2">
        <PiggyBank class="w-5 h-5 text-teal-600" />
        <h3 class="text-base font-bold text-slate-900">Bolsillos de Ahorro y Patrimonio</h3>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div
          v-for="p in props.goals.pockets.filter((x) => !x.isArchived)"
          :key="p.id"
          class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2.5"
        >
          <div class="flex items-start justify-between gap-2">
            <div>
              <span
                class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full"
                :class="p.isPropertyEquity ? 'bg-indigo-50 text-indigo-700' : 'bg-teal-50 text-teal-700'"
              >
                {{ p.isPropertyEquity ? 'Inmueble / Patrimonio' : 'Ahorro líquido' }}
              </span>
              <h4 class="text-sm font-bold text-slate-900 mt-1">{{ p.name }}</h4>
            </div>
            <span class="text-xs font-bold tabular-nums text-slate-500">{{ p.progressPct }}%</span>
          </div>

          <div class="text-2xl font-extrabold tabular-nums text-slate-900">
            {{ formatCop(p.currentBalanceCop) }}
          </div>

          <div class="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              class="h-full rounded-full"
              :class="p.isPropertyEquity ? 'bg-indigo-500' : 'bg-teal-500'"
              :style="{ width: `${Math.min(100, p.progressPct)}%` }"
            />
          </div>

          <p v-if="p.notes" class="text-[11px] text-slate-500 leading-snug">{{ p.notes }}</p>

          <div class="flex gap-2 pt-1">
            <button
              v-if="!p.isPropertyEquity"
              type="button"
              @click="emit('deposit-pocket', p.id)"
              class="flex-1 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold"
            >
              + Abonar / Retirar
            </button>
            <button
              type="button"
              @click="editPocketInitial(p.id, p.name, p.initialBalanceCop)"
              class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 hover:border-slate-400 text-slate-700 text-xs font-semibold"
            >
              Ajustar base
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Metas Globales -->
    <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
      <h3 class="text-sm font-bold text-slate-900">Ajustar metas de 5 años</h3>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-[11px] font-semibold text-slate-500 mb-1">Meta Casa Chía (COP)</label>
          <input
            type="text"
            inputmode="numeric"
            :value="chiaGoalInput"
            @input="chiaGoalInput = formatCopInput(($event.target as HTMLInputElement).value)"
            class="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl tabular-nums font-semibold"
          />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-500 mb-1">Fondo Emergencia (COP)</label>
          <input
            type="text"
            inputmode="numeric"
            :value="emergGoalInput"
            @input="emergGoalInput = formatCopInput(($event.target as HTMLInputElement).value)"
            class="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl tabular-nums font-semibold"
          />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-500 mb-1">Meta ahorro mensual</label>
          <input
            type="text"
            inputmode="numeric"
            :value="monthlyTargetInput"
            @input="monthlyTargetInput = formatCopInput(($event.target as HTMLInputElement).value)"
            class="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl tabular-nums font-semibold"
          />
        </div>
      </div>
      <button
        type="button"
        :disabled="props.busy"
        @click="saveGoals"
        class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
      >
        Guardar metas
      </button>
    </section>

    <!-- Centro de Respaldos Eternos (Google Drive + Excel/CSV + JSON) -->
    <section class="bg-slate-900 text-white rounded-2xl p-5 shadow-lg space-y-4">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <div class="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-300 flex items-center justify-center">
            <CloudUpload class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-base font-bold">Centro de Respaldos Eternos</h3>
            <p class="text-xs text-slate-400">
              Tus datos viven en SQL (Cloudflare D1) y se copian en formatos abiertos a tu Google Drive.
            </p>
          </div>
        </div>
      </div>

      <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 text-xs space-y-1">
        <div class="flex items-center justify-between">
          <span class="text-slate-400">Google Drive:</span>
          <span class="font-bold" :class="props.driveStatus.connected ? 'text-emerald-400' : 'text-amber-300'">
            {{ props.driveStatus.connected ? `Conectado (${props.driveStatus.google_email})` : 'Pendiente por conectar' }}
          </span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-slate-400">Último respaldo:</span>
          <span class="text-slate-200">{{ formatDateTime(props.driveStatus.last_backup_at) }}</span>
        </div>
        <p v-if="props.driveStatus.last_backup_error" class="text-rose-400 pt-1">
          Último aviso: {{ props.driveStatus.last_backup_error }}
        </p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          v-if="props.driveStatus.connected"
          type="button"
          :disabled="props.busy"
          @click="emit('drive-sync')"
          class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold transition"
        >
          <RefreshCw class="w-4 h-4" /> Respaldar ahora en Google Drive
        </button>
        <a
          v-else-if="props.oauthConfigured"
          href="/api/auth/google/start?connect_drive=1"
          class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold transition"
        >
          <CloudUpload class="w-4 h-4" /> Conectar mi Google Drive
        </a>
        <button
          v-else
          type="button"
          @click="showOAuthGuide = !showOAuthGuide"
          class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold"
        >
          <CloudUpload class="w-4 h-4" /> Cómo activar respaldo automático Drive
        </button>

        <a
          href="/api/backup/export.csv"
          class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
        >
          <FileSpreadsheet class="w-4 h-4" /> Descargar Excel (.csv)
        </a>

        <a
          href="/api/backup/export.json"
          class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold transition"
        >
          <Download class="w-4 h-4" /> Descargar copia completa (.json)
        </a>

        <button
          v-if="props.currentUser.role === 'admin'"
          type="button"
          :disabled="props.busy"
          @click="fileInput?.click()"
          class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition"
        >
          <Upload class="w-4 h-4" /> Restaurar copia (.json)
        </button>
        <input ref="fileInput" type="file" accept=".json,application/json" class="hidden" @change="onRestoreFile" />
      </div>

      <div v-if="showOAuthGuide" class="rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs text-slate-300 space-y-2">
        <p class="font-bold text-amber-300">Guía rápida (100% gratis, permiso drive.file):</p>
        <ol class="list-decimal list-inside space-y-1 text-slate-400">
          <li>En Google Cloud Console crea un proyecto gratuito y habilita <strong>Google Drive API</strong>.</li>
          <li>Crea credenciales <strong>OAuth Client ID (Web Application)</strong> con URI de redirección:<br /><code class="text-sky-300 break-all">{{ callbackUrl }}</code></li>
          <li>Guarda <code class="text-emerald-300">GOOGLE_CLIENT_ID</code> y <code class="text-emerald-300">GOOGLE_CLIENT_SECRET</code> con <code>wrangler secret put</code> y vuelve a entrar con Google.</li>
        </ol>
      </div>
    </section>

    <!-- Miembros del Hogar -->
    <section class="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
      <div class="flex items-center gap-2">
        <Shield class="w-4 h-4 text-emerald-600" />
        <div>
          <h3 class="text-base font-bold text-slate-900">Correos autorizados del hogar</h3>
          <p class="text-xs text-slate-500">Solo estos correos de Google pueden entrar a MesFlow.</p>
        </div>
      </div>

      <div class="divide-y divide-slate-100">
        <div
          v-for="u in props.householdUsers"
          :key="u.id"
          class="py-2.5 flex items-center justify-between gap-2"
        >
          <div>
            <div class="text-sm font-bold text-slate-900">
              {{ u.display_name }}
              <span class="ml-1.5 text-[10px] uppercase font-bold px-2 py-0.5 rounded-full" :class="u.role === 'admin' ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'">
                {{ u.role === 'admin' ? 'Admin' : 'Miembro' }}
              </span>
            </div>
            <div class="text-xs text-slate-500">{{ u.email }}</div>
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

      <form
        v-if="props.currentUser.role === 'admin'"
        @submit.prevent="submitUser"
        class="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-100"
      >
        <input
          type="text"
          v-model="newUserName"
          placeholder="Nombre (ej. Laura)"
          class="sm:col-span-3 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
        />
        <input
          type="email"
          v-model="newUserEmail"
          placeholder="correo@gmail.com"
          class="sm:col-span-6 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
        />
        <button
          type="submit"
          :disabled="props.busy"
          class="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold"
        >
          <UserPlus class="w-3.5 h-3.5" /> Autorizar
        </button>
      </form>
    </section>
  </div>
</template>
