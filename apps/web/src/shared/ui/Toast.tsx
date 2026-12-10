// Toasts: a dark pill in both themes, bottom-end stack (above the tab bar on a phone), live-region announced
// (errors assertive), pause on hover/focus, optional action (Undo).

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CircleCheck, Info, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';

const DEFAULT_DURATION_MS = 5000;
const MAX_VISIBLE = 4;

export type ToastTone = 'success' | 'error' | 'info';

const TONE_STYLES: Record<ToastTone, { icon: LucideIcon; className: string }> = {
  // The pill is the page's text colour, so the icons take the pill's own text colour: the shape tells them apart.
  success: { icon: CircleCheck, className: 'opacity-80' },
  error: { icon: TriangleAlert, className: '' },
  info: { icon: Info, className: 'opacity-80' },
};

export interface ToastOptions {
  tone?: ToastTone;
  title: string;
  body?: ReactNode;
  action?: { label: string; onClick: () => void };
  /** Milliseconds on screen; 0 keeps it until closed. Default 5 seconds, and 0 for an error. */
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
    // A duration of 0 keeps the toast until the person closes it.
    if (paused || toast.duration <= 0) return undefined;
    const started = Date.now();
    const timer = window.setTimeout(() => onDismiss(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [paused, toast.id, toast.duration, onDismiss]);

  return (
    <li
      className="animate-rise pointer-events-auto flex w-max max-w-[min(26rem,calc(100vw-1.5rem))] items-start gap-2.5 rounded-card bg-fg px-3.5 py-2.5 text-sm text-surface shadow-e3"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon aria-hidden="true" size={16} className={`mt-0.5 shrink-0 ${className} ${toast.tone === 'success' ? 'animate-pop' : ''}`} />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{toast.title}</p>
        {toast.body && <p className="mt-0.5 opacity-80">{toast.body}</p>}
      </div>
      {action && (
        <button
          type="button"
          className="shrink-0 font-semibold underline underline-offset-2"
          onClick={() => {
            action.onClick();
            onDismiss(toast.id);
          }}
        >
          {action.label}
        </button>
      )}
      <button type="button" aria-label={t('common.close')} className="mt-0.5 shrink-0 opacity-70 hover:opacity-100" onClick={() => onDismiss(toast.id)}>
        <X aria-hidden="true" size={16} />
      </button>
    </li>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((item) => item.id !== id)), []);
  const show = useCallback<ShowToast>(({ tone = 'success', duration = tone === 'error' ? 0 : DEFAULT_DURATION_MS, ...rest }) => {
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
      <div className="no-print pointer-events-none fixed bottom-[calc(70px+env(safe-area-inset-bottom))] end-3 z-[60] flex flex-col items-end gap-2 md:bottom-5 md:end-5">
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
