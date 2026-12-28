import { reactive, ref } from 'vue';

export type DialogTone = 'brand' | 'danger' | 'warning' | 'info' | 'success';

export interface ConfirmOptions {
  title: string;
  description?: string;
  highlight?: string;
  highlightSub?: string;
  confirmText?: string;
  cancelText?: string;
  tone?: DialogTone;
}

export interface AlertOptions {
  title: string;
  description?: string;
  highlight?: string;
  confirmText?: string;
  tone?: DialogTone;
}

export interface PromptAmountOptions {
  title: string;
  subtitle?: string;
  label?: string;
  initialAmount?: number | null;
  placeholder?: string;
  helperText?: string;
  confirmText?: string;
  cancelText?: string;
  allowEmpty?: boolean;
  emptyActionLabel?: string;
  accentColor?: string;
  presets?: number[];
}

export interface ToastItem {
  id: number;
  type: 'ok' | 'error' | 'info';
  title: string;
  detail?: string;
  durationMs: number;
}

type ActiveModal =
  | {
      kind: 'confirm';
      options: ConfirmOptions;
      resolve: (value: boolean) => void;
    }
  | {
      kind: 'alert';
      options: AlertOptions;
      resolve: () => void;
    }
  | {
      kind: 'prompt-amount';
      options: PromptAmountOptions;
      resolve: (value: number | null | undefined) => void;
    };

const activeModal = ref<ActiveModal | null>(null);
const toasts = reactive<ToastItem[]>([]);
let nextToastId = 1;

function dismissToast(id: number) {
  const idx = toasts.findIndex((t) => t.id === id);
  if (idx !== -1) toasts.splice(idx, 1);
}

function pushToast(title: string, type: 'ok' | 'error' | 'info' = 'ok', detail?: string, durationMs = 3800) {
  const id = nextToastId++;
  toasts.push({ id, type, title, detail, durationMs });
  if (toasts.length > 4) {
    toasts.shift();
  }
  setTimeout(() => {
    dismissToast(id);
  }, durationMs);
}

function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    activeModal.value = { kind: 'confirm', options, resolve };
  });
}

function alert(options: AlertOptions): Promise<void> {
  return new Promise((resolve) => {
    activeModal.value = { kind: 'alert', options, resolve };
  });
}

/**
 * Resolves to:
 * - `undefined` if the user cancelled
 * - `null` if `allowEmpty` is true and the user cleared/left empty
 * - `number` (>= 0) when confirmed with a COP value
 */
function promptAmount(options: PromptAmountOptions): Promise<number | null | undefined> {
  return new Promise((resolve) => {
    activeModal.value = { kind: 'prompt-amount', options, resolve };
  });
}

function settleCancel() {
  const current = activeModal.value;
  if (!current) return;
  activeModal.value = null;
  if (current.kind === 'confirm') current.resolve(false);
  else if (current.kind === 'alert') current.resolve();
  else current.resolve(undefined);
}

function settleConfirm(amountResult?: number | null) {
  const current = activeModal.value;
  if (!current) return;
  activeModal.value = null;
  if (current.kind === 'confirm') current.resolve(true);
  else if (current.kind === 'alert') current.resolve();
  else current.resolve(amountResult ?? null);
}

export function useDialog() {
  return {
    activeModal,
    toasts,
    confirm,
    alert,
    promptAmount,
    pushToast,
    dismissToast,
    settleCancel,
    settleConfirm,
  };
}
