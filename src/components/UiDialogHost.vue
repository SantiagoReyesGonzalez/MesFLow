<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-vue-next';
import { formatCop } from '@shared/finance';
import { useDialog, type DialogTone } from '../composables/useDialog';
import { formatCopInput, parseCopInput } from '../lib/api';

const dialog = useDialog();
const amountText = ref('');
const amountInputRef = ref<HTMLInputElement | null>(null);

watch(
  () => dialog.activeModal.value,
  async (modal) => {
    if (modal?.kind === 'prompt-amount') {
      const init = modal.options.initialAmount;
      amountText.value = init && init > 0 ? formatCopInput(String(init)) : init === 0 ? '0' : '';
      await nextTick();
      if (amountInputRef.value) {
        amountInputRef.value.focus();
        amountInputRef.value.select();
      }
    }
  }
);

function onKeydown(ev: KeyboardEvent) {
  if (!dialog.activeModal.value) return;
  if (ev.key === 'Escape') {
    ev.preventDefault();
    dialog.settleCancel();
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));

function submitPromptAmount() {
  const modal = dialog.activeModal.value;
  if (!modal || modal.kind !== 'prompt-amount') return;
  const trimmed = amountText.value.trim();
  if (!trimmed) {
    if (modal.options.allowEmpty) {
      dialog.settleConfirm(null);
      return;
    }
    dialog.settleConfirm(0);
    return;
  }
  const parsed = parseCopInput(trimmed);
  if (parsed <= 0 && modal.options.allowEmpty) {
    dialog.settleConfirm(null);
    return;
  }
  dialog.settleConfirm(parsed);
}

function selectPreset(val: number) {
  amountText.value = formatCopInput(String(val));
  nextTick(() => amountInputRef.value?.focus());
}

function clearAndSubmitEmpty() {
  dialog.settleConfirm(null);
}

function toneStyles(tone: DialogTone = 'brand') {
  if (tone === 'danger') {
    return {
      iconBg: 'bg-rose-50 text-rose-600 border-rose-100',
      cta: 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs',
      badge: 'bg-rose-50/70 border-rose-200/80 text-rose-900',
    };
  }
  if (tone === 'warning') {
    return {
      iconBg: 'bg-amber-50 text-amber-600 border-amber-100',
      cta: 'bg-[#191C1F] hover:bg-slate-800 text-white shadow-xs',
      badge: 'bg-amber-50/70 border-amber-200/80 text-amber-950',
    };
  }
  if (tone === 'success') {
    return {
      iconBg: 'bg-emerald-50 text-emerald-600 border-emerald-100',
      cta: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs',
      badge: 'bg-emerald-50/70 border-emerald-200/80 text-emerald-950',
    };
  }
  if (tone === 'info') {
    return {
      iconBg: 'bg-slate-100 text-[#191C1F] border-slate-200',
      cta: 'bg-[#191C1F] hover:bg-slate-800 text-white shadow-xs',
      badge: 'bg-[#F8F9FB] border-[#E6E8EC] text-[#191C1F]',
    };
  }
  return {
    iconBg: 'bg-[#FFF2EC] text-[#FF692D] border-[#FFD9C8]',
    cta: 'bg-[#FF692D] hover:bg-[#EA581C] text-white shadow-xs',
    badge: 'bg-[#FFF8F5] border-[#FFE1D4] text-[#191C1F]',
  };
}
</script>

<template>
  <!-- Custom Monarch-style Modal Layer -->
  <Transition name="mf-modal">
    <div
      v-if="dialog.activeModal.value"
      class="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#191C1F]/45 backdrop-blur-[3px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      @click.self="dialog.settleCancel()"
    >
      <!-- PROMPT AMOUNT MODAL -->
      <div
        v-if="dialog.activeModal.value.kind === 'prompt-amount'"
        class="mf-modal-panel w-full sm:max-w-[440px] bg-white rounded-t-3xl sm:rounded-2xl border border-[#E6E8EC] shadow-2xl overflow-hidden"
      >
        <form @submit.prevent="submitPromptAmount" class="p-6 space-y-5">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-start gap-3 min-w-0">
              <div
                class="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
                :class="toneStyles('brand').iconBg"
              >
                <span
                  v-if="dialog.activeModal.value.options.accentColor"
                  class="w-3.5 h-3.5 rounded-full ring-4 ring-white shadow-xs"
                  :style="{ backgroundColor: dialog.activeModal.value.options.accentColor }"
                />
                <SlidersHorizontal v-else class="w-5 h-5" />
              </div>
              <div class="min-w-0">
                <h3 class="text-base font-extrabold text-[#191C1F] leading-snug">
                  {{ dialog.activeModal.value.options.title }}
                </h3>
                <p v-if="dialog.activeModal.value.options.subtitle" class="text-xs text-[#6B7280] mt-0.5 leading-relaxed">
                  {{ dialog.activeModal.value.options.subtitle }}
                </p>
              </div>
            </div>
            <button
              type="button"
              @click="dialog.settleCancel()"
              class="p-1.5 text-[#9AA2AE] hover:text-[#191C1F] hover:bg-[#F3F4F6] rounded-lg transition shrink-0"
              aria-label="Cerrar"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="space-y-2.5">
            <div class="flex items-center justify-between">
              <label class="text-xs font-semibold text-[#4F5662]">
                {{ dialog.activeModal.value.options.label ?? 'Valor en pesos (COP)' }}
              </label>
              <span
                v-if="dialog.activeModal.value.options.initialAmount && dialog.activeModal.value.options.initialAmount > 0"
                class="text-[11px] text-[#7A828E] tabular-nums"
              >
                Actual: <strong class="text-[#4F5662]">{{ formatCop(dialog.activeModal.value.options.initialAmount) }}</strong>
              </span>
            </div>

            <div class="relative">
              <span class="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-extrabold text-[#9AA2AE] select-none">$</span>
              <input
                ref="amountInputRef"
                type="text"
                inputmode="numeric"
                :value="amountText"
                @input="amountText = formatCopInput(($event.target as HTMLInputElement).value)"
                :placeholder="dialog.activeModal.value.options.placeholder ?? '0'"
                class="w-full pl-9 pr-14 py-3.5 text-2xl font-extrabold tabular-nums text-[#191C1F] bg-[#F8F9FB] border border-[#DDE1E7] rounded-xl focus:outline-none focus:bg-white focus:border-[#FF692D] focus:ring-4 focus:ring-[#FF692D]/10 transition"
              />
              <span class="absolute right-4 top-1/2 -translate-y-1/2 text-[11px] font-bold tracking-wide text-[#9AA2AE] select-none">
                COP
              </span>
            </div>

            <div
              v-if="dialog.activeModal.value.options.presets && dialog.activeModal.value.options.presets.length > 0"
              class="flex flex-wrap gap-1.5 pt-0.5"
            >
              <button
                v-for="preset in dialog.activeModal.value.options.presets"
                :key="preset"
                type="button"
                @click="selectPreset(preset)"
                class="px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums bg-[#F6F7F9] hover:bg-[#FFF2EC] text-[#4F5662] hover:text-[#D94E18] border border-[#E6E8EC] hover:border-[#FFC5AD] transition"
              >
                {{ formatCop(preset) }}
              </button>
            </div>

            <p v-if="dialog.activeModal.value.options.helperText" class="text-[11px] text-[#7A828E] leading-relaxed">
              {{ dialog.activeModal.value.options.helperText }}
            </p>
          </div>

          <div class="flex items-center justify-between gap-2 pt-2 border-t border-[#EFEFF2]">
            <button
              v-if="dialog.activeModal.value.options.allowEmpty"
              type="button"
              @click="clearAndSubmitEmpty"
              class="px-3 py-2 rounded-xl text-xs font-semibold text-[#7A828E] hover:text-rose-600 hover:bg-rose-50 transition"
            >
              {{ dialog.activeModal.value.options.emptyActionLabel ?? 'Dejar sin tope' }}
            </button>
            <div v-else />

            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="dialog.settleCancel()"
                class="px-4 py-2.5 rounded-xl text-xs font-bold text-[#4F5662] bg-[#F6F7F9] hover:bg-[#EAECEF] transition"
              >
                {{ dialog.activeModal.value.options.cancelText ?? 'Cancelar' }}
              </button>
              <button
                type="submit"
                class="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#FF692D] hover:bg-[#EA581C] text-white shadow-xs transition"
              >
                {{ dialog.activeModal.value.options.confirmText ?? 'Guardar' }}
              </button>
            </div>
          </div>
        </form>
      </div>

      <!-- CONFIRM / ALERT MODAL -->
      <div
        v-else
        class="mf-modal-panel w-full sm:max-w-[420px] bg-white rounded-t-3xl sm:rounded-2xl border border-[#E6E8EC] shadow-2xl overflow-hidden"
      >
        <div class="p-6 space-y-4">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-start gap-3.5 min-w-0">
              <div
                class="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
                :class="toneStyles(dialog.activeModal.value.options.tone ?? 'brand').iconBg"
              >
                <Trash2 v-if="dialog.activeModal.value.options.tone === 'danger' && dialog.activeModal.value.kind === 'confirm'" class="w-5 h-5" />
                <AlertCircle v-else-if="dialog.activeModal.value.options.tone === 'danger'" class="w-5 h-5" />
                <AlertTriangle v-else-if="dialog.activeModal.value.options.tone === 'warning'" class="w-5 h-5" />
                <CheckCircle2 v-else-if="dialog.activeModal.value.options.tone === 'success'" class="w-5 h-5" />
                <Info v-else class="w-5 h-5" />
              </div>

              <div class="min-w-0 pt-0.5">
                <h3 class="text-base font-extrabold text-[#191C1F] leading-snug">
                  {{ dialog.activeModal.value.options.title }}
                </h3>
                <p
                  v-if="dialog.activeModal.value.options.description"
                  class="text-xs text-[#606770] mt-1 leading-relaxed"
                >
                  {{ dialog.activeModal.value.options.description }}
                </p>
              </div>
            </div>

            <button
              type="button"
              @click="dialog.settleCancel()"
              class="p-1.5 text-[#9AA2AE] hover:text-[#191C1F] hover:bg-[#F3F4F6] rounded-lg transition shrink-0"
              aria-label="Cerrar"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div
            v-if="dialog.activeModal.value.options.highlight"
            class="px-3.5 py-2.5 rounded-xl border text-xs font-bold"
            :class="toneStyles(dialog.activeModal.value.options.tone ?? 'brand').badge"
          >
            <div class="truncate">{{ dialog.activeModal.value.options.highlight }}</div>
            <div
              v-if="dialog.activeModal.value.kind === 'confirm' && dialog.activeModal.value.options.highlightSub"
              class="text-[11px] font-medium opacity-75 mt-0.5"
            >
              {{ dialog.activeModal.value.options.highlightSub }}
            </div>
          </div>

          <div class="flex items-center justify-end gap-2 pt-2 border-t border-[#EFEFF2]">
            <button
              v-if="dialog.activeModal.value.kind === 'confirm'"
              type="button"
              @click="dialog.settleCancel()"
              class="px-4 py-2.5 rounded-xl text-xs font-bold text-[#4F5662] bg-[#F6F7F9] hover:bg-[#EAECEF] transition"
            >
              {{ dialog.activeModal.value.options.cancelText ?? 'Cancelar' }}
            </button>
            <button
              type="button"
              @click="dialog.settleConfirm()"
              class="px-5 py-2.5 rounded-xl text-xs font-bold transition"
              :class="toneStyles(dialog.activeModal.value.options.tone ?? 'brand').cta"
            >
              {{ dialog.activeModal.value.options.confirmText ?? (dialog.activeModal.value.kind === 'confirm' ? 'Confirmar' : 'Entendido') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Transition>

  <!-- Monarch-style Floating Toast Stack -->
  <div
    class="fixed top-4 right-4 sm:top-auto sm:bottom-6 sm:right-6 z-[65] flex flex-col gap-2 w-[calc(100vw-2rem)] sm:w-[340px] pointer-events-none"
    aria-live="polite"
  >
    <TransitionGroup name="mf-toast">
      <div
        v-for="t in dialog.toasts"
        :key="t.id"
        class="pointer-events-auto relative overflow-hidden bg-white border border-[#E6E8EC] rounded-2xl shadow-[0_12px_32px_rgba(16,24,40,0.12)] px-4 py-3 flex items-start gap-3"
      >
        <div
          class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
          :class="
            t.type === 'ok'
              ? 'bg-emerald-50 text-emerald-600'
              : t.type === 'error'
                ? 'bg-rose-50 text-rose-600'
                : 'bg-[#FFF2EC] text-[#FF692D]'
          "
        >
          <CheckCircle2 v-if="t.type === 'ok'" class="w-4 h-4" />
          <AlertCircle v-else-if="t.type === 'error'" class="w-4 h-4" />
          <Info v-else class="w-4 h-4" />
        </div>

        <div class="min-w-0 flex-1 pr-1">
          <div class="text-xs font-bold text-[#191C1F] leading-snug">{{ t.title }}</div>
          <div v-if="t.detail" class="text-[11px] text-[#6B7280] mt-0.5 leading-snug">{{ t.detail }}</div>
        </div>

        <button
          type="button"
          @click="dialog.dismissToast(t.id)"
          class="p-1 text-[#9AA2AE] hover:text-[#191C1F] rounded-md transition shrink-0"
          aria-label="Cerrar notificación"
        >
          <X class="w-3.5 h-3.5" />
        </button>

        <!-- Subtle progress strip -->
        <div
          class="absolute bottom-0 left-0 h-[2.5px] mf-toast-bar"
          :class="
            t.type === 'ok' ? 'bg-emerald-500' : t.type === 'error' ? 'bg-rose-500' : 'bg-[#FF692D]'
          "
          :style="{ animationDuration: `${t.durationMs}ms` }"
        />
      </div>
    </TransitionGroup>
  </div>
</template>
