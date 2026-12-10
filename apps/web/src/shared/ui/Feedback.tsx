// Inline feedback: errors, notices, skeletons, empty states.

import type { ReactNode } from 'react';
import { Info, RotateCcw, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';

interface ErrorBoxProps {
  /** Nothing is rendered without a message. */
  message: string | null | undefined;
  onRetry?: () => void;
}

export function ErrorBox({ message, onRetry }: ErrorBoxProps) {
  const { t } = useI18n();
  if (!message) return null;
  return (
    <div role="alert" className="animate-rise mb-4 flex items-start gap-2 rounded-tile border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger-fg">
      <TriangleAlert aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="inline-flex shrink-0 items-center gap-1 font-semibold underline underline-offset-2">
          <RotateCcw aria-hidden="true" size={14} />{t('common.retry')}
        </button>
      )}
    </div>
  );
}

const NOTICE_TONES = {
  neutral: 'border-line bg-sunken text-muted',
  info: 'border-primary-line bg-primary-soft text-fg',
  signal: 'border-signal-line bg-signal-soft text-signal-fg',
  success: 'border-success-line bg-success-soft text-success-fg',
  /** Something an agent did or wrote. */
  agent: 'border-agent-line bg-agent-soft text-agent-fg',
} as const;

interface NoticeProps {
  children: ReactNode;
  tone?: keyof typeof NOTICE_TONES;
  icon?: LucideIcon;
  /** Extra classes, e.g. `mb-0` inside a tight block. */
  className?: string;
}

export function Notice({ children, tone = 'neutral', icon: Icon = Info, className = '' }: NoticeProps) {
  return (
    <div className={`mb-4 flex items-start gap-2 rounded-tile border px-3 py-[9px] text-sm ${NOTICE_TONES[tone]} ${className}`}>
      <Icon aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Skeleton({ className = 'h-3 w-full' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

const SKELETON_WIDTHS = ['w-11/12', 'w-8/12', 'w-10/12', 'w-6/12', 'w-9/12'] as const;

/** Content-shaped placeholder: a few rows of varying width. */
export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-label={t('common.loading')} className="space-y-3 py-2">
      {Array.from({ length: rows }, (_, index) => <Skeleton key={index} className={`h-3 ${SKELETON_WIDTHS[index % SKELETON_WIDTHS.length]}`} />)}
    </div>
  );
}

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      {Icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] bg-sunken text-muted ring-1 ring-inset ring-line">
          <Icon aria-hidden="true" size={20} />
        </div>
      )}
      <p className="text-md font-semibold text-fg">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
