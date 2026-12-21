// Stat tiles (a number that leads somewhere) and progress bars (fill from the reading start edge).

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { useCountUp } from './hooks.ts';

interface StatTileProps {
  label: string;
  /** Null when there is nothing to work the number out from yet: a dash. */
  value: number | null;
  /** How the number is written (money, percent). Default: as it is. */
  format?: (value: number) => string;
  /** Where the number leads. Without it the tile is plain text. */
  to?: string;
  icon?: LucideIcon;
  /** One line under the value: what the number is made of, or how it changed. */
  detail?: ReactNode;
  /** The amber surface: this number waits for the person. */
  attention?: boolean;
}

export function StatTile({ label, value, format = String, to, icon: Icon, detail, attention = false }: StatTileProps) {
  const shown = useCountUp(value ?? 0);
  const look = `flex flex-col gap-0.5 rounded-card border px-4 py-3.5 ${attention ? 'border-signal-line bg-signal-soft' : 'border-line bg-surface'}`;
  const content = (
    <>
      <span className={`flex items-center justify-between gap-2 text-xs font-medium ${attention ? 'text-signal-fg' : 'text-subtle'}`}>
        {label}
        {Icon && <Icon aria-hidden="true" size={15} />}
      </span>
      <span className="tabular tight text-3xl font-bold text-fg">{value === null ? '—' : format(shown)}</span>
      {detail && <span className="text-xs text-muted">{detail}</span>}
    </>
  );
  if (!to) return <div className={look}>{content}</div>;
  return <Link to={to} className={`${look} transition-[border-color,box-shadow] transition-ui hover:border-line-strong hover:shadow-e1`}>{content}</Link>;
}

/** The previous name of StatTile; `to` was required. */
export function KpiTile(props: StatTileProps & { to: string }) {
  return <StatTile {...props} />;
}

const BAR_TONES = { chart: 'bg-chart', success: 'bg-success', signal: 'bg-signal' } as const;

interface ProgressBarProps {
  value: number;
  max: number;
  tone?: keyof typeof BAR_TONES;
  label: string;
}

export function ProgressBar({ value, max, tone = 'chart', label }: ProgressBarProps) {
  const ratio = max <= 0 ? 0 : Math.min(1, value / max);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className="h-1.5 w-full overflow-hidden rounded-full bg-chart-track">
      <div className={`bar-fill h-full w-full rounded-full ${BAR_TONES[tone]}`} style={{ transform: `scaleX(${ratio})` }} />
    </div>
  );
}
