import { toast } from 'sonner';
import type { ReactNode } from 'react';
import { translateText, localizeNode } from '../i18n/display';

const DEDUPE_WINDOW_MS = 800;
const recentToasts = new Map<string, number>();

const activeSaveTokens = new Set<string>();
let savingDelayTimer: ReturnType<typeof setTimeout> | null = null;
let savingToastVisible = false;

function pruneRecent(now: number) {
  for (const [k, ts] of recentToasts.entries()) {
    if (now - ts > DEDUPE_WINDOW_MS * 4) recentToasts.delete(k);
  }
}

function shouldSkipDuplicate(key: string): boolean {
  const now = Date.now();
  const last = recentToasts.get(key);
  if (last !== undefined && now - last < DEDUPE_WINDOW_MS) {
    return true;
  }
  recentToasts.set(key, now);
  if (recentToasts.size > 64) pruneRecent(now);
  return false;
}

function clearSavingTimer() {
  if (savingDelayTimer !== null) {
    clearTimeout(savingDelayTimer);
    savingDelayTimer = null;
  }
}

function dismissSavingToastOnly() {
  clearSavingTimer();
  if (savingToastVisible) {
    savingToastVisible = false;
  }
  toast.dismiss('saving-changes');
}

function normalizeMessage(message: unknown, fallback: string): string {
  if (typeof message === 'string' && message.trim()) return message;
  if (message instanceof Error && message.message) return message.message;
  if (message && typeof message === 'object' && 'message' in (message as any)) {
    const m = (message as any).message;
    if (typeof m === 'string' && m.trim()) return m;
  }
  if (message !== undefined && message !== null) return String(message);
  return fallback;
}

function toastKey(kind: string, text: string, description?: ReactNode): string {
  const desc = typeof description === 'string' || typeof description === 'number' ? `:${String(description)}` : '';
  return `${kind}:${text}${desc}`;
}

export const showToast = {
  creditLimit: (message: string, href: string, bucket: 'ai' | 'email') => {
    toast.warning(translateText(message), {
      id: `credit-limit-${bucket}`,
      duration: 10000,
      action: { label: translateText('Plans & add-ons'), onClick: () => window.location.assign(href) },
    });
  },
  beginSaving: (token: string, delayMs = 450) => {
    if (!token) return;
    activeSaveTokens.add(token);
    if (savingToastVisible || savingDelayTimer !== null) return;
    savingDelayTimer = setTimeout(() => {
      savingDelayTimer = null;
      if (activeSaveTokens.size === 0) return;
      savingToastVisible = true;
      toast.info(translateText('Saving changes…'), {
        id: 'saving-changes',
        duration: Infinity,
      });
    }, Math.max(0, delayMs));
  },
  endSaving: (token: string, outcome: 'saved' | 'error' | 'cancelled', message?: string) => {
    if (token) activeSaveTokens.delete(token);
    if (activeSaveTokens.size > 0) return;
    dismissSavingToastOnly();
    if (outcome === 'saved') {
      const text = translateText(normalizeMessage(message, 'Changes saved'));
      const key = toastKey('success', text);
      if (shouldSkipDuplicate(key)) return;
      toast.success(text, {
        id: message && message !== 'Changes saved' ? key : 'changes-saved',
        icon: '✓',
        className: 'group-[.toaster]:border-green-100 dark:group-[.toaster]:border-green-900/30 group-[.toaster]:bg-green-50/50 dark:group-[.toaster]:bg-green-900/10',
      });
    }
  },
  dismissSaving: () => {
    activeSaveTokens.clear();
    dismissSavingToastOnly();
  },
  success: (message: unknown, description?: ReactNode) => {
    const text = translateText(normalizeMessage(message, 'Action completed successfully'));
    const key = toastKey('success', text, description);
    if (shouldSkipDuplicate(key)) return;
    toast.success(text, {
      id: key,
      description: description ? localizeNode(description) : undefined,
      icon: '✓',
      className: 'group-[.toaster]:border-green-100 dark:group-[.toaster]:border-green-900/30 group-[.toaster]:bg-green-50/50 dark:group-[.toaster]:bg-green-900/10',
    });
  },
  error: (message: unknown, description?: ReactNode) => {
    const text = translateText(normalizeMessage(message, 'The action could not be completed. Please try again.'));
    if (activeSaveTokens.size === 0) {
      dismissSavingToastOnly();
    }
    const key = toastKey('error', text, description);
    if (shouldSkipDuplicate(key)) return;
    toast.error(text, {
      id: key,
      description: description ? localizeNode(description) : undefined,
      duration: 5000,
      icon: '✕',
      className: 'group-[.toaster]:border-red-100 dark:group-[.toaster]:border-red-900/30 group-[.toaster]:bg-red-50/50 dark:group-[.toaster]:bg-red-900/10',
    });
  },
  info: (message: unknown, description?: ReactNode) => {
    const text = translateText(normalizeMessage(message, 'Information'));
    const key = toastKey('info', text, description);
    if (shouldSkipDuplicate(key)) return;
    toast.info(text, {
      id: key,
      description: description ? localizeNode(description) : undefined,
      icon: 'ℹ',
      className: 'group-[.toaster]:border-blue-100 dark:group-[.toaster]:border-blue-900/30 group-[.toaster]:bg-blue-50/50 dark:group-[.toaster]:bg-blue-900/10',
    });
  },
  warning: (message: unknown, description?: ReactNode) => {
    const text = translateText(normalizeMessage(message, 'Warning'));
    const key = toastKey('warning', text, description);
    if (shouldSkipDuplicate(key)) return;
    toast.warning(text, {
      id: key,
      description: description ? localizeNode(description) : undefined,
      icon: '⚠',
      className: 'group-[.toaster]:border-orange-100 dark:group-[.toaster]:border-orange-900/30 group-[.toaster]:bg-orange-50/50 dark:group-[.toaster]:bg-orange-900/10',
    });
  },
  promise: <T>(
    promise: Promise<T>,
    {
      loading,
      success,
      error,
    }: {
      loading: string;
      success: string | ((data: T) => string);
      error: string | ((err: any) => string);
    }
  ) => {
    toast.promise(promise, {
      loading: translateText(loading),
      success: typeof success === 'function' ? (data: T) => translateText(success(data)) : translateText(success),
      error: typeof error === 'function' ? (err: any) => translateText(error(err)) : translateText(error),
    });
  },
};

export { toast };
