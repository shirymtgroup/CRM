// Toasts: bottom-end stack, live-region announced (errors assertive), pause on hover/focus, optional action (Undo).

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleCheck, Info, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';

const DEFAULT_DURATION_MS = 5000;
const MAX_VISIBLE = 4;

export type ToastTone = 'success' | 'error' | 'info';

const TONE_STYLES: Record<ToastTone, { icon: LucideIcon; className: string }> = {
  success: { icon: CircleCheck, className: 'text-success-fg' },
  error: { icon: TriangleAlert, className: 'text-danger-fg' },
  info: { icon: Info, className: 'text-link' },
};

export interface ToastOptions {
  tone?: ToastTone;
  title: string;
  body?: ReactNode;
  action?: { label: string; onClick: () => void };
  duration?: number;
}

interface ToastEntry extends ToastOptions {
  id: number;
  tone: ToastTone;
  duration: number;
}

export type ShowToast = (options: ToastOptions) => number;

const ToastContext = createContext<ShowToast | null>(null);

function ToastItem({ toast, onDismiss }: { toast: ToastEntry; onDismiss: (id: number) => void }) {
  const { t } = useI18n();
  const [paused, setPaused] = useState(false);
  const remaining = useRef(toast.duration);
  const { icon: Icon, className } = TONE_STYLES[toast.tone];
  const { action } = toast;

  useEffect(() => {
    if (paused) return undefined;
    const started = Date.now();
    const timer = window.setTimeout(() => onDismiss(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [paused, toast.id, onDismiss]);

  return (
    <li
      className="animate-rise pointer-events-auto flex w-[min(24rem,calc(100vw-2rem))] items-start gap-3 rounded-[10px] border border-line bg-surface p-3 text-sm shadow-e3"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon aria-hidden="true" size={20} className={`mt-0.5 shrink-0 ${className} ${toast.tone === 'success' ? 'animate-pop' : ''}`} />
      <div className="flex-1">
        <p className="font-medium text-fg">{toast.title}</p>
        {toast.body && <p className="mt-0.5 text-muted">{toast.body}</p>}
      </div>
      {action && (
        <button
          type="button"
          className="shrink-0 font-semibold text-link underline"
          onClick={() => {
            action.onClick();
            onDismiss(toast.id);
          }}
        >
          {action.label}
        </button>
      )}
      <button type="button" aria-label={t('common.close')} className="shrink-0 text-subtle hover:text-fg" onClick={() => onDismiss(toast.id)}>
        <X aria-hidden="true" size={16} />
      </button>
    </li>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((item) => item.id !== id)), []);
  const show = useCallback<ShowToast>(({ tone = 'success', duration = DEFAULT_DURATION_MS, ...rest }) => {
    const id = nextId.current;
    nextId.current += 1;
    setToasts((list) => [...list.slice(1 - MAX_VISIBLE), { ...rest, id, tone, duration }]);
    return id;
  }, []);

  const polite = toasts.filter((item) => item.tone !== 'error');
  const assertive = toasts.filter((item) => item.tone === 'error');
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-20 end-4 z-[60] flex flex-col items-end gap-2 md:bottom-4">
        {/* Live regions wrap the lists: a role on the <ol> itself would hide its list semantics from screen readers. */}
        <div role="status" aria-live="polite">
          <ol className="flex flex-col gap-2">{polite.map((item) => <ToastItem key={item.id} toast={item} onDismiss={dismiss} />)}</ol>
        </div>
        <div role="alert" aria-live="assertive">
          <ol className="flex flex-col gap-2">{assertive.map((item) => <ToastItem key={item.id} toast={item} onDismiss={dismiss} />)}</ol>
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast must be used inside ToastProvider');
  return show;
}
