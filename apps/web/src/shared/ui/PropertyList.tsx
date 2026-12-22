// Label and value rows of a record's rail. A value may be an InlineEdit or any other node.

import type { ReactNode } from 'react';

export interface PropertyItem {
  key: string;
  label: string;
  value: ReactNode;
}

interface PropertyListProps {
  items: readonly PropertyItem[];
  className?: string;
}

export function PropertyList({ items, className = '' }: PropertyListProps) {
  return (
    <dl className={`grid grid-cols-[112px_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-sm ${className}`}>
      {items.map((item) => {
        const plain = typeof item.value === 'string' || typeof item.value === 'number';
        const missing = item.value === null || item.value === undefined || item.value === '';
        return (
          <div key={item.key} className="contents">
            <dt className="py-[5px] text-subtle">{item.label}</dt>
            <dd className={`min-w-0 [overflow-wrap:anywhere] not-has-[[data-field]]:px-1.5 not-has-[[data-field]]:py-[5px] ${plain || missing ? 'font-medium text-fg' : ''}`}>
              {missing ? '—' : plain ? <bdi>{item.value}</bdi> : item.value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
