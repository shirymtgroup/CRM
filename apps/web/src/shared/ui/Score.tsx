// A lead card's score: the ring (0–100), the tier letter, and the parts the score is made of.

import type { CSSProperties } from 'react';
import type { SCORE_TIERS } from '@ymt/domain';

export type ScoreTier = (typeof SCORE_TIERS)[number];

interface ScoreRingProps {
  /** 0 to 100; values outside are clamped. */
  score: number;
  size?: 56 | 36;
  /** Accessible name, e.g. "Score 82 of 100". */
  label: string;
  className?: string;
}

export function ScoreRing({ score, size = 56, label, className = '' }: ScoreRingProps) {
  const shown = Math.round(Math.min(100, Math.max(0, score)));
  return (
    <span
      role="img"
      aria-label={label}
      style={{ '--p': shown } as CSSProperties}
      className={`score-ring tabular inline-flex shrink-0 items-center justify-center rounded-full font-bold text-fg ${size === 56 ? 'h-14 w-14 text-lg' : 'h-9 w-9 text-xs'} ${className}`}
    >
      {shown}
    </span>
  );
}

const TIER_TONES: Record<ScoreTier, string> = {
  A: 'bg-success-soft text-success-fg ring-success-line',
  B: 'bg-primary-soft text-link ring-primary-line',
  C: 'bg-sunken text-muted ring-line',
};

interface TierBadgeProps {
  tier: ScoreTier;
  /** Accessible name, e.g. "Tier A". */
  label: string;
  className?: string;
}

export function TierBadge({ tier, label, className = '' }: TierBadgeProps) {
  return (
    <span role="img" aria-label={label} className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-2xs font-bold ring-1 ring-inset ${TIER_TONES[tier]} ${className}`}>
      {tier}
    </span>
  );
}

export interface ScorePart {
  key: string;
  label: string;
  points: number;
  max: number;
  /** Why the part got these points. */
  reason?: string;
}

interface ScorePartsProps {
  parts: readonly ScorePart[];
  className?: string;
}

export function ScoreParts({ parts, className = '' }: ScorePartsProps) {
  return (
    <ul className={`flex flex-col gap-3 ${className}`}>
      {parts.map((part) => {
        const ratio = part.max <= 0 ? 0 : Math.min(1, Math.max(0, part.points / part.max));
        return (
          <li key={part.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-xs">
            <span className="truncate text-muted">{part.label}</span>
            <span dir="ltr" className="tabular font-medium text-fg">{part.points}/{part.max}</span>
            <div role="progressbar" aria-label={part.label} aria-valuemin={0} aria-valuemax={part.max} aria-valuenow={part.points} className="col-span-2 h-1.5 overflow-hidden rounded-full bg-chart-track">
              <div className="bar-fill h-full w-full rounded-full bg-chart" style={{ transform: `scaleX(${ratio})` }} />
            </div>
            {part.reason && <span className="col-span-2 text-subtle">{part.reason}</span>}
          </li>
        );
      })}
    </ul>
  );
}
