// Badges. StatusBadge always shows icon + text (status is never conveyed by color alone).

import type { ReactNode } from 'react';
import { Circle, CircleCheck, CircleX, Clock, Info, type LucideIcon } from 'lucide-react';
import type {
  DEAL_STATUSES, DRAFT_STATUSES, MEETING_STATUSES, REVIEW_STATUSES, SCORE_TIERS, SEARCH_SESSION_STATUSES,
  SEARCH_TEMPLATE_STATUSES, VERDICTS,
} from '@ymt/domain';

const TONES = {
  neutral: 'bg-sunken text-muted',
  info: 'bg-info-soft text-link',
  signal: 'bg-signal-soft text-signal-fg',
  success: 'bg-success-soft text-success-fg',
  danger: 'bg-danger-soft text-danger-fg',
} as const;
export type Tone = keyof typeof TONES;

const TONE_ICONS: Record<Tone, LucideIcon> = { neutral: Circle, info: Info, signal: Clock, success: CircleCheck, danger: CircleX };

type TonesOf<Values extends readonly string[]> = Record<Values[number], Tone>;

// Status → tone, in one place. Each map must cover every value the database allows (the domain lists).
export const STATUS_TONES = {
  draft: { pending: 'signal', approved: 'info', rejected: 'danger', sent: 'success' } satisfies TonesOf<typeof DRAFT_STATUSES>,
  deal: { open: 'info', won: 'success', lost: 'danger' } satisfies TonesOf<typeof DEAL_STATUSES>,
  meeting: { scheduled: 'info', done: 'success', cancelled: 'neutral' } satisfies TonesOf<typeof MEETING_STATUSES>,
  leadCard: {
    draft: 'signal', needs_review: 'signal', manual_assignment: 'signal', accepted: 'success', verify: 'info', deferred: 'neutral',
    rejected: 'danger',
  } satisfies TonesOf<typeof REVIEW_STATUSES>,
  searchSession: { open: 'info', finished: 'success', failed: 'danger' } satisfies TonesOf<typeof SEARCH_SESSION_STATUSES>,
  verdict: { match: 'success', weak: 'signal', defer: 'neutral', no_match: 'danger' } satisfies TonesOf<typeof VERDICTS>,
  tier: { A: 'success', B: 'info', C: 'neutral' } satisfies TonesOf<typeof SCORE_TIERS>,
  searchTemplate: { active: 'success', paused: 'neutral' } satisfies TonesOf<typeof SEARCH_TEMPLATE_STATUSES>,
} as const;
export type StatusDomain = keyof typeof STATUS_TONES;

/** The tone of a status that came from the database. An unknown pair is a bug, so it throws. */
export function statusTone(domain: StatusDomain, status: string): Tone {
  const tones: Readonly<Record<string, Tone>> = STATUS_TONES[domain];
  const tone = tones[status];
  if (!tone) throw new Error(`No tone for ${domain}.${status}`);
  return tone;
}

interface BadgeProps {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-medium leading-5 ${TONES[tone]} ${className}`}>{children}</span>;
}

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  const Icon = TONE_ICONS[tone];
  return (
    <Badge tone={tone}>
      <Icon aria-hidden="true" size={13} strokeWidth={2.25} />
      {children}
    </Badge>
  );
}

interface CountBadgeProps {
  count: number;
  tone?: 'signal' | 'sidebar';
  label: string;
}

/** Small numeric counter (navigation badges). Announced via its label. */
export function CountBadge({ count, tone = 'signal', label }: CountBadgeProps) {
  if (count <= 0) return null;
  return (
    <span role="img" aria-label={label} className={`tabular min-w-5 rounded-full px-1.5 text-center text-xs font-bold leading-5 ${tone === 'signal' ? 'bg-signal text-on-signal' : 'bg-sidebar-active text-sidebar-fg'}`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}
