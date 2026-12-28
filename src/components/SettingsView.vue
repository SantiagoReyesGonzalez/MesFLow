<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  CloudUpload,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  RefreshCw,
  Shield,
  Upload,
  UserPlus,
} from 'lucide-vue-next';
import type { DriveStatus, HouseholdUser } from '@shared/types';
import { useDialog } from '../composables/useDialog';

const dialog = useDialog();

const props = defineProps<{
  householdUsers: HouseholdUser[];
  currentUser: HouseholdUser;
  driveStatus: DriveStatus;
  oauthConfigured: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'add-user', payload: { email: string; display_name: string; role: 'admin' | 'member' }): void;
  (e: 'toggle-user', id: string, isActive: 0 | 1): void;
  (e: 'drive-sync'): void;
  (e: 'restore-json', payload: unknown): void;
}>();

const newUserEmail = ref('');
const newUserName = ref('');
const showOAuthGuide = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);

const callbackUrl = computed(() => `${window.location.origin}/api/auth/google/callback`);
const driveFolderUrl = computed(() =>
  props.driveStatus.drive_folder_id
    ? `https://drive.google.com/drive/folders/${encodeURIComponent(props.driveStatus.drive_folder_id)}`
    : null
);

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

async function confirmToggleUser(u: HouseholdUser) {
  const deactivating = u.is_active === 1;
  const ok = await dialog.confirm({
    title: deactivating ? `¿Desactivar a ${u.display_name}?` : `¿Reactivar a ${u.display_name}?`,
    description: deactivating
      ? 'No podrá iniciar sesión en MesFlow hasta que vuelvas a activarlo. Su historial de registros se conserva intacto.'
      : 'Podrá volver a entrar a MesFlow con su cuenta de Google.',
    highlight: `${u.display_name} · ${u.email}`,
    confirmText: deactivating ? 'Sí, desactivar' : 'Sí, activar',
    tone: deactivating ? 'danger' : 'success',
  });
  if (ok) emit('toggle-user', u.id, deactivating ? 0 : 1);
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
  <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
    <!-- Left 6 Cols: Respaldos Eternos (Google Drive + Excel + JSON) -->
    <section class="xl:col-span-6 mf-card p-5 sm:p-6 space-y-5">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-[#FFF2EC] text-[#FF692D] flex items-center justify-center shrink-0">
            <CloudUpload class="w-5 h-5" />
          </div>
          <div>
            <h2 class="text-base font-bold text-[#191C1F]">Respaldos Eternos (Google Drive + Excel)</h2>
            <p class="text-xs text-[#7A828E]">
              Base SQL D1 en Cloudflare + copias abiertas en tu Drive para 5–10+ años.
            </p>
          </div>
        </div>
      </div>

      <div class="rounded-xl bg-[#F8F9FB] border border-[#EFEFF2] p-4 text-xs space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[#6B7280]">Estado de Google Drive</span>
          <span class="font-bold text-right" :class="props.driveStatus.connected ? 'text-emerald-700' : 'text-amber-700'">
            {{ props.driveStatus.connected ? `Conectado (${props.driveStatus.google_email})` : 'Pendiente por conectar' }}
          </span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-[#6B7280]">Carpeta en tu Drive</span>
          <span class="inline-flex items-center gap-1.5 font-semibold text-[#191C1F]">
            <FolderOpen class="w-3.5 h-3.5 text-[#FF692D]" />
            <span>Mi unidad / MesFlow - Respaldos</span>
          </span>
        </div>
        <div class="flex items-center justify-between gap-2">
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
          class="group mf-btn-primary inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold"
        >
          <RefreshCw class="w-4 h-4 transition-transform duration-300 group-hover:rotate-180" /> Respaldar ahora en Drive
        </button>
        <a
          v-else-if="props.oauthConfigured"
          href="/api/auth/google/start?connect_drive=1"
          class="mf-btn-primary inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold"
        >
          <CloudUpload class="w-4 h-4" /> Conectar Google Drive
        </a>
        <button
          v-else
          type="button"
          @click="showOAuthGuide = !showOAuthGuide"
          class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold transition"
        >
          <CloudUpload class="w-4 h-4" /> Cómo conectar Drive
        </button>

        <a
          href="/api/backup/export.csv"
          class="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs hover:shadow-[0_8px_18px_-5px_rgba(16,185,129,0.45)] hover:-translate-y-0.5 active:scale-[0.985] transition-all duration-200"
        >
          <FileSpreadsheet class="w-4 h-4" /> Descargar Excel (.csv)
        </a>

        <a
          href="/api/backup/export.json"
          class="mf-btn-secondary inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold"
        >
          <Download class="w-4 h-4" /> Copia completa (.json)
        </a>

        <button
          v-if="props.currentUser.role === 'admin'"
          type="button"
          :disabled="props.busy"
          @click="fileInput?.click()"
          class="mf-btn-secondary inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold"
        >
          <Upload class="w-4 h-4" /> Restaurar copia (.json)
        </button>
        <input ref="fileInput" type="file" accept=".json,application/json" class="hidden" @change="onRestoreFile" />
      </div>

      <a
        v-if="driveFolderUrl"
        :href="driveFolderUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="mf-btn-secondary w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold"
      >
        <FolderOpen class="w-4 h-4 text-[#FF692D]" />
        <span>Abrir carpeta "MesFlow - Respaldos" en Google Drive</span>
        <ExternalLink class="w-3.5 h-3.5 text-[#8A929E]" />
      </a>

      <div class="rounded-xl bg-[#FAFBFD] border border-[#EFEFF2] p-3.5 text-[11px] text-[#6B7280] space-y-1">
        <div class="font-bold text-[#4F5662]">Archivos que se guardan en tu Drive:</div>
        <ul class="list-disc list-inside space-y-0.5">
          <li><code>mesflow_movimientos.csv</code> — tabla lista para abrir en Excel o Sheets.</li>
          <li><code>mesflow_respaldo_completo.json</code> — copia completa restaurable.</li>
          <li><code>mesflow_AAAA-MM.json</code> — foto histórica mensual para 5–10+ años.</li>
        </ul>
      </div>

      <div v-if="showOAuthGuide" class="rounded-xl bg-[#F8F9FB] border border-[#E6E8EC] p-4 text-xs text-[#4F5662] space-y-1.5">
        <p class="font-bold text-[#191C1F]">URI de redirección configurada:</p>
        <code class="block text-[#D94E18] break-all">{{ callbackUrl }}</code>
      </div>
    </section>

    <!-- Right 6 Cols: Miembros autorizados del hogar -->
    <section class="xl:col-span-6 mf-card p-5 sm:p-6 space-y-4">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
          <Shield class="w-5 h-5" />
        </div>
        <div>
          <h2 class="text-base font-bold text-[#191C1F]">Miembros autorizados del hogar</h2>
          <p class="text-xs text-[#7A828E]">Solo estos correos de Google pueden entrar a MesFlow.</p>
        </div>
      </div>

      <div class="divide-y divide-[#EFEFF2]">
        <div
          v-for="u in props.householdUsers"
          :key="u.id"
          class="py-3 flex items-center justify-between gap-2"
        >
          <div class="min-w-0">
            <div class="text-sm font-bold text-[#191C1F] flex items-center gap-1.5 flex-wrap">
              <span>{{ u.display_name }}</span>
              <span
                class="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full"
                :class="u.role === 'admin' ? 'bg-emerald-50 text-emerald-700' : 'bg-[#FFF2EC] text-[#D94E18]'"
              >
                {{ u.role === 'admin' ? 'Admin' : 'Miembro' }}
              </span>
              <span
                v-if="u.is_active === 0"
                class="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500"
              >
                Inactivo
              </span>
            </div>
            <div class="text-xs text-[#7A828E] truncate">{{ u.email }}</div>
          </div>
          <button
            v-if="props.currentUser.role === 'admin' && u.id !== props.currentUser.id"
            type="button"
            @click="confirmToggleUser(u)"
            class="text-xs font-semibold px-3 py-1.5 rounded-lg border transition hover:-translate-y-px active:scale-95 shrink-0"
            :class="
              u.is_active === 1
                ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
            "
          >
            {{ u.is_active === 1 ? 'Desactivar' : 'Activar' }}
          </button>
        </div>
      </div>

      <form
        v-if="props.currentUser.role === 'admin'"
        @submit.prevent="submitUser"
        class="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-3 border-t border-[#EFEFF2]"
      >
        <input
          type="text"
          v-model="newUserName"
          placeholder="Nombre (ej. Laura)"
          class="sm:col-span-4 px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D]"
        />
        <input
          type="email"
          v-model="newUserEmail"
          placeholder="correo@gmail.com"
          class="sm:col-span-5 px-3 py-2 text-xs bg-[#F8F9FB] border border-[#E2E5EA] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D]"
        />
        <button
          type="submit"
          :disabled="props.busy"
          class="mf-btn-dark sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold"
        >
          <UserPlus class="w-3.5 h-3.5" /> Autorizar
        </button>
      </form>
    </section>
  </div>
</template>
