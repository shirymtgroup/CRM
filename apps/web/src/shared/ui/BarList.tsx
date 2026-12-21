// Amounts compared as bars, one row each: the name, the figure, and a bar from the reading start edge. All bars share
// one colour, because the name says which is which.

import type { ReactNode } from 'react';
import { ProgressBar } from './Kpi.tsx';

export interface BarItem {
  key: string;
  label: string;
  value: number;
  /** The figure as it is read. */
  text: ReactNode;
}

interface BarListProps {
  label: string;
  items: readonly BarItem[];
  /** The value of a full bar. Default: the largest one. */
  max?: number;
}

export function BarList({ label, items, max }: BarListProps) {
  const most = max ?? Math.max(0, ...items.map((item) => item.value));
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-sm">
          <span dir="auto" className="truncate">{item.label}</span>
          <span className="tabular text-muted">{item.text}</span>
          <span className="col-span-2"><ProgressBar value={item.value} max={most} label={item.label} /></span>
        </li>
      ))}
    </ul>
  );
}
