// The lead-flow board: one column per step, a card per lead. It scrolls sideways inside itself; on a phone the
// columns snap one at a time.

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface BoardProps {
  /** Accessible name: "Lead flow board". */
  label: string;
  children: ReactNode;
  className?: string;
}

export function Board({ label, children, className = '' }: BoardProps) {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be reachable by keyboard
    <div role="region" aria-label={label} tabIndex={0} className={`flex min-h-full items-start gap-3 relative overflow-x-auto px-5 py-4 max-md:snap-x max-md:snap-mandatory max-md:p-3 ${className}`}>
      {children}
    </div>
  );
}

interface BoardColumnProps {
  title: string;
  /** How many cards the step holds (may be more than are shown). */
  count: number;
  /** One muted line under the title. */
  hint?: ReactNode;
  /** No cards: the column narrows and shows `emptyLabel` in a dashed box. */
  empty?: boolean;
  emptyLabel: string;
  children?: ReactNode;
}

export function BoardColumn({ title, count, hint, empty = false, emptyLabel, children }: BoardColumnProps) {
  return (
    <section
      aria-label={title}
      className={`flex shrink-0 grow-0 flex-col gap-2 rounded-card border border-line bg-sunken p-2 max-md:snap-center ${empty ? 'basis-[150px] max-md:basis-[40vw]' : 'basis-[264px] max-md:basis-[82vw]'}`}
    >
      <header className="flex items-start gap-2 px-1.5 py-1">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-fg">{title}</h3>
          {hint && <p className="text-xs text-subtle">{hint}</p>}
        </div>
        <span className="tabular text-xs font-semibold text-subtle">{count}</span>
      </header>
      {empty
        ? <p className="rounded-tile border border-dashed border-line-strong px-2 py-3.5 text-center text-xs text-subtle">{emptyLabel}</p>
        : children}
    </section>
  );
}

interface BoardCardProps {
  /** Opens the record. Without it the card is a button (`onClick`). */
  to?: string;
  onClick?: () => void;
  title: ReactNode;
  /** One small line under the title: market, days at the step. */
  meta?: ReactNode;
  /** At the end of the title line: the tier. */
  end?: ReactNode;
  /** The next step and its date, under a hairline. */
  next?: ReactNode;
  /** The next step waits for the signed-in person: amber start edge and amber next line. */
  needsYou?: boolean;
}

export function BoardCard({ to, onClick, title, meta, end, next, needsYou = false }: BoardCardProps) {
  const className = `block w-full rounded-tile border border-line bg-surface px-3 py-2.5 text-start shadow-e1 transition-[box-shadow,transform] transition-ui hover:-translate-y-px hover:shadow-e2 ${needsYou ? 'border-s-[3px] border-s-signal' : ''}`;
  const body = (
    <>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">{title}</span>
        {end && <span className="shrink-0">{end}</span>}
      </span>
      {meta && <span className="block truncate text-xs text-subtle">{meta}</span>}
      {next && (
        <span className={`mt-2 flex items-center gap-1.5 border-t border-line pt-2 text-xs font-medium ${needsYou ? 'text-signal-fg' : 'text-subtle'}`}>{next}</span>
      )}
    </>
  );
  return to
    ? <Link to={to} data-needs-you={needsYou || undefined} className={className}>{body}</Link>
    : <button type="button" onClick={onClick} data-needs-you={needsYou || undefined} className={className}>{body}</button>;
}
