import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { cn } from '@/lib/cn';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';
export interface ToastItem {
  id: number;
  kind: ToastKind;
  title: ReactNode;
  description?: ReactNode;
  action?: { label: string; onClick: () => void };
  duration: number;
}

interface ToastStore {
  toasts: ToastItem[];
  push: (t: Omit<ToastItem, 'id' | 'duration'> & { duration?: number }) => number;
  dismiss: (id: number) => void;
}

let seq = 0;
export const useToastStore = create<ToastStore>((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = ++seq;
    const duration = t.duration ?? (t.kind === 'error' ? 6000 : 3500);
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...t, id, duration }] }));
    if (duration > 0) setTimeout(() => get().dismiss(id), duration);
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

type Opts = { description?: ReactNode; action?: ToastItem['action']; duration?: number };
const push = (kind: ToastKind) => (title: ReactNode, opts: Opts = {}) => useToastStore.getState().push({ kind, title, ...opts });

/** Imperative toast API: `toast.success('Saved')`. */
export const toast = {
  success: push('success'),
  error: push('error'),
  info: push('info'),
  warning: push('warning'),
  /** Convenience for caught API errors. */
  fromError: (e: unknown, fallback = 'Something went wrong') =>
    push('error')((e as Error)?.message || fallback),
  dismiss: (id: number) => useToastStore.getState().dismiss(id),
};

const icons: Record<ToastKind, ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-success" />,
  error: <XCircle className="h-4 w-4 text-danger" />,
  info: <Info className="h-4 w-4 text-info" />,
  warning: <AlertTriangle className="h-4 w-4 text-warning" />,
};
const bars: Record<ToastKind, string> = { success: 'bg-success', error: 'bg-danger', info: 'bg-info', warning: 'bg-warning' };

export function Toaster() {
  const { toasts, dismiss } = useToastStore();
  return createPortal(
    <div className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite" aria-relevant="additions">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, transition: { duration: 0.15 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-xl border border-border bg-surface px-4 py-3 shadow-pop"
          >
            <span className={cn('absolute inset-y-0 left-0 w-1', bars[t.kind])} />
            <span className="mt-0.5">{icons[t.kind]}</span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-text">{t.title}</div>
              {t.description && <div className="mt-0.5 text-xs text-muted">{t.description}</div>}
              {t.action && (
                <button
                  type="button"
                  className="mt-1.5 text-xs font-semibold text-accent hover:underline"
                  onClick={() => { t.action!.onClick(); dismiss(t.id); }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="rounded p-0.5 text-muted hover:text-text">
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
