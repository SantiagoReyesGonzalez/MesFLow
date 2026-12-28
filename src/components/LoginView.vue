<script setup lang="ts">
import { computed } from 'vue';
import { ShieldCheck, CloudUpload, Database, Smartphone, ArrowRight } from 'lucide-vue-next';

const props = defineProps<{
  oauthConfigured: boolean;
  devModeAvailable: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'dev-login'): void;
}>();

const callbackUrl = computed(() => `${window.location.origin}/api/auth/google/callback`);
</script>

<template>
  <div class="min-h-screen bg-[#F6F7F9] text-[#191C1F] flex items-center justify-center p-4">
    <div class="w-full max-w-[440px] space-y-6">
      <div class="text-center space-y-3">
        <div class="mx-auto w-14 h-14 rounded-2xl bg-[#191C1F] flex items-center justify-center shadow-md">
          <img src="/icon.svg" alt="MesFlow" class="w-10 h-10" />
        </div>
        <div>
          <h1 class="text-3xl font-extrabold tracking-tight text-[#191C1F]">MesFlow</h1>
          <p class="text-sm text-[#606770] mt-1">
            Finanzas claras, control de fugas y meta Casa Chía 2031 para Santiago y Laura.
          </p>
        </div>
      </div>

      <div class="mf-card p-6 sm:p-7 space-y-5">
        <div class="grid grid-cols-3 gap-2.5 text-center text-xs">
          <div class="bg-[#F6F7F9] border border-[#EAECEF] rounded-xl p-3 space-y-1.5">
            <Database class="w-4 h-4 mx-auto text-[#FF692D]" />
            <div class="font-semibold text-[#191C1F]">SQL gratis</div>
          </div>
          <div class="bg-[#F6F7F9] border border-[#EAECEF] rounded-xl p-3 space-y-1.5">
            <CloudUpload class="w-4 h-4 mx-auto text-emerald-600" />
            <div class="font-semibold text-[#191C1F]">Copia Drive</div>
          </div>
          <div class="bg-[#F6F7F9] border border-[#EAECEF] rounded-xl p-3 space-y-1.5">
            <ShieldCheck class="w-4 h-4 mx-auto text-slate-700" />
            <div class="font-semibold text-[#191C1F]">Solo hogar</div>
          </div>
        </div>

        <a
          v-if="props.oauthConfigured"
          href="/api/auth/google/start"
          class="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF692D] hover:bg-[#EA581C] text-white font-semibold py-3.5 px-4 shadow-xs transition"
        >
          <span>Continuar con Google</span>
          <ArrowRight class="w-4 h-4" />
        </a>

        <button
          v-if="props.devModeAvailable"
          type="button"
          :disabled="props.busy"
          @click="emit('dev-login')"
          class="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#191C1F] hover:bg-slate-800 text-white font-semibold py-3.5 px-4 transition disabled:opacity-50"
        >
          <Smartphone class="w-4 h-4 text-emerald-400" />
          <span>{{ props.busy ? 'Entrando...' : 'Entrar en Modo Local (Santiago)' }}</span>
        </button>

        <div
          v-if="!props.oauthConfigured"
          class="rounded-xl bg-amber-50/70 border border-amber-200 p-4 text-xs text-slate-700 space-y-2"
        >
          <p class="font-bold text-amber-900">Configuración pendiente de Google OAuth:</p>
          <ol class="list-decimal list-inside space-y-1 text-slate-600">
            <li>Crea un <strong>OAuth Client ID (Web)</strong> en Google Cloud Console y habilita <strong>Google Drive API</strong>.</li>
            <li>Agrega esta URL de retorno:<br /><code class="text-[#191C1F] font-semibold break-all">{{ callbackUrl }}</code></li>
            <li>Guarda <code>GOOGLE_CLIENT_ID</code> y <code>GOOGLE_CLIENT_SECRET</code> en Cloudflare.</li>
          </ol>
        </div>
      </div>

      <p class="text-center text-xs text-[#8A929E]">
        Acceso privado protegido por lista blanca del hogar.
      </p>
    </div>
  </div>
</template>
