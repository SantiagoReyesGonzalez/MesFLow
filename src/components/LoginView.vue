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
  <div class="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
    <div class="w-full max-w-md space-y-6">
      <div class="text-center space-y-3">
        <div class="mx-auto w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center shadow-lg">
          <img src="/icon.svg" alt="MesFlow" class="w-12 h-12" />
        </div>
        <h1 class="text-3xl font-bold tracking-tight">MesFlow</h1>
        <p class="text-slate-400 text-sm">
          Control mensual de gastos, fugas y ahorros a 5 años para Santiago y Laura.
        </p>
      </div>

      <div class="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
        <div class="grid grid-cols-3 gap-2 text-center text-xs text-slate-300">
          <div class="bg-slate-950/60 border border-slate-800/80 rounded-xl p-2.5 space-y-1">
            <Database class="w-4 h-4 mx-auto text-emerald-400" />
            <div class="font-medium">SQL gratis</div>
          </div>
          <div class="bg-slate-950/60 border border-slate-800/80 rounded-xl p-2.5 space-y-1">
            <CloudUpload class="w-4 h-4 mx-auto text-sky-400" />
            <div class="font-medium">Backup Drive</div>
          </div>
          <div class="bg-slate-950/60 border border-slate-800/80 rounded-xl p-2.5 space-y-1">
            <ShieldCheck class="w-4 h-4 mx-auto text-amber-400" />
            <div class="font-medium">Solo hogar</div>
          </div>
        </div>

        <a
          v-if="props.oauthConfigured"
          href="/api/auth/google/start"
          class="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-3 px-4 transition"
        >
          <span>Entrar con Google</span>
          <ArrowRight class="w-4 h-4" />
        </a>

        <button
          v-if="props.devModeAvailable"
          type="button"
          :disabled="props.busy"
          @click="emit('dev-login')"
          class="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold py-3 px-4 transition disabled:opacity-50"
        >
          <Smartphone class="w-4 h-4 text-emerald-400" />
          <span>{{ props.busy ? 'Entrando...' : 'Entrar en Modo Local (Santiago)' }}</span>
        </button>

        <div
          v-if="!props.oauthConfigured"
          class="rounded-xl bg-slate-950 border border-amber-500/30 p-4 text-xs text-slate-300 space-y-2"
        >
          <p class="font-semibold text-amber-300">Para activar el inicio de sesión con Google y el respaldo automático en Drive:</p>
          <ol class="list-decimal list-inside space-y-1 text-slate-400">
            <li>Crea un <strong>OAuth Client ID (Web)</strong> gratis en Google Cloud Console y activa <strong>Google Drive API</strong>.</li>
            <li>Agrega esta URL de retorno autorizada:<br /><code class="text-sky-300 break-all">{{ callbackUrl }}</code></li>
            <li>Configura <code class="text-emerald-300">GOOGLE_CLIENT_ID</code> y <code class="text-emerald-300">GOOGLE_CLIENT_SECRET</code> en Cloudflare Workers.</li>
          </ol>
        </div>
      </div>

      <p class="text-center text-xs text-slate-500">
        Solo los correos autorizados del hogar pueden ver o registrar información.
      </p>
    </div>
  </div>
</template>
