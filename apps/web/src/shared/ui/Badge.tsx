// Badges. A status is always text beside a dot of the tone's colour: colour is never the only signal.

import type { ReactNode } from 'react';
import type {
  CONTACT_STATUSES, DRAFT_STATUSES, EVIDENCE_CHECKS, LEAD_STATUSES, MEETING_STATUSES, SCORE_TIERS, SEARCH_SESSION_STATUSES,
  SEARCH_TEMPLATE_STATUSES, VERDICTS,
} from '@ymt/domain';

const TONES = {
  neutral: 'bg-sunken text-muted ring-line',
  info: 'bg-primary-soft text-link ring-primary-line',
  signal: 'bg-signal-soft text-signal-fg ring-signal-line',
  success: 'bg-success-soft text-success-fg ring-success-line',
  danger: 'bg-danger-soft text-danger-fg ring-danger-line',
  /** Written or found by an agent. */
  agent: 'bg-agent-soft text-agent-fg ring-agent-line',
} as const;
export type Tone = keyof typeof TONES;

type TonesOf<Values extends readonly string[]> = Record<Values[number], Tone>;

// Status → tone, in one place. Each map must cover every value the database allows (the domain lists).
export const STATUS_TONES = {
  draft: { pending: 'signal', approved: 'info', rejected: 'danger', sent: 'success' } satisfies TonesOf<typeof DRAFT_STATUSES>,
  meeting: { scheduled: 'info', done: 'success', cancelled: 'neutral' } satisfies TonesOf<typeof MEETING_STATUSES>,
  lead: {
    needs_review: 'signal', manual_assignment: 'signal', verify: 'info', deferred: 'neutral', rejected: 'danger', open: 'info', won: 'success',
    lost: 'danger',
  } satisfies TonesOf<typeof LEAD_STATUSES>,
  contact: { suggested: 'agent', confirmed: 'success', dismissed: 'neutral' } satisfies TonesOf<typeof CONTACT_STATUSES>,
  searchSession: { open: 'info', finished: 'success', failed: 'danger' } satisfies TonesOf<typeof SEARCH_SESSION_STATUSES>,
  verdict: { match: 'success', weak: 'signal', defer: 'neutral', no_match: 'danger' } satisfies TonesOf<typeof VERDICTS>,
  tier: { A: 'success', B: 'info', C: 'neutral' } satisfies TonesOf<typeof SCORE_TIERS>,
  searchTemplate: { active: 'success', paused: 'neutral' } satisfies TonesOf<typeof SEARCH_TEMPLATE_STATUSES>,
  evidenceCheck: { unchecked: 'neutral', confirmed: 'success', not_confirmed: 'danger', not_checkable: 'neutral' } satisfies TonesOf<typeof EVIDENCE_CHECKS>,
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
  /** A 6px dot of the tone's colour before the text. */
  dot?: boolean;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', dot = false, children, className = '' }: BadgeProps) {
  return (
    <span className={`inline-flex h-5 items-center gap-[5px] whitespace-nowrap rounded-full px-[7px] text-xs font-medium ring-1 ring-inset ${TONES[tone]} ${className}`}>
      {dot && <span aria-hidden="true" data-dot className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-85" />}
      {children}
    </span>
  );
}

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <Badge tone={tone} dot>{children}</Badge>;
}

interface CountBadgeProps {
  count: number;
  /** `hot` (amber): this many wait for you. `quiet` (grey): just a number. */
  tone?: 'hot' | 'quiet';
  label: string;
  className?: string;
}

/** Small numeric counter (navigation, tabs, section titles). Announced via its label. */
export function CountBadge({ count, tone = 'hot', label, className = '' }: CountBadgeProps) {
  if (count <= 0) return null;
  return (
    <span role="img" aria-label={label} className={`tabular inline-block h-[18px] min-w-5 rounded-full px-1.5 text-center text-2xs font-semibold leading-[18px] ${tone === 'hot' ? 'bg-signal-soft text-signal-fg ring-1 ring-inset ring-signal-line' : 'bg-sunken text-muted ring-1 ring-inset ring-line'} ${className}`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}
