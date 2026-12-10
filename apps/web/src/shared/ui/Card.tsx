// Grouped content: Card (hairline box, no shadow) and DefinitionList (read-only label and value rows).
// A card groups related content inside a page; it is not the default wrapper of a page section (see Section).

import { useId, type ReactNode } from 'react';

export { PageHeader } from './Page.tsx';

interface CardProps {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}

export function Card({ title, actions, children, className = '', padded = true }: CardProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={title ? titleId : undefined} className={`rounded-card border border-line bg-surface ${className}`}>
      {(title || actions) && (
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
          {title && <h2 id={titleId} className="text-sm font-semibold text-fg">{title}</h2>}
          {actions && <div className="ms-auto flex flex-wrap items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={padded ? 'p-4' : ''}>{children}</div>
    </section>
  );
}

export type DefinitionItem = readonly [label: string, value: ReactNode];

interface DefinitionListProps {
  items: readonly DefinitionItem[];
  /** The label above the value, for very narrow places. */
  stacked?: boolean;
}

/** Label/value pairs. String values are bidi-isolated so mixed Hebrew/English stays readable. For editable rows use PropertyList. */
export function DefinitionList({ items, stacked = false }: DefinitionListProps) {
  return (
    <dl className={`m-0 grid gap-x-2 text-sm ${stacked ? 'grid-cols-1' : 'grid-cols-[112px_minmax(0,1fr)] gap-y-0.5'}`}>
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className={`text-subtle ${stacked ? 'pt-2 text-xs' : 'py-[5px]'}`}>{label}</dt>
          <dd className={`m-0 min-w-0 font-medium text-fg [overflow-wrap:anywhere] ${stacked ? '' : 'py-[5px]'}`}>{typeof value === 'string' ? <bdi>{value}</bdi> : (value ?? '—')}</dd>
        </div>
      ))}
    </dl>
  );
}
