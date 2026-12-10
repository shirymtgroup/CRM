// Pass or fail lines, e.g. the checks a draft must pass before it can be approved.

import type { ReactNode } from 'react';
import { Check, X } from 'lucide-react';

export interface CheckItem {
  key: string;
  label: ReactNode;
  passed: boolean;
  /** Why it failed, or what was checked. */
  detail?: ReactNode;
}

interface CheckListProps {
  items: readonly CheckItem[];
  /** Accessible name of the list. */
  label: string;
  /** The states in words, for screen readers. */
  passedLabel: string;
  failedLabel: string;
  className?: string;
}

export function CheckList({ items, label, passedLabel, failedLabel, className = '' }: CheckListProps) {
  return (
    <ul aria-label={label} className={`flex flex-col gap-1.5 text-sm ${className}`}>
      {items.map((item) => {
        const Icon = item.passed ? Check : X;
        return (
          <li key={item.key} data-passed={item.passed} className="flex items-start gap-2">
            <Icon aria-hidden="true" size={15} strokeWidth={2.5} className={`mt-[3px] shrink-0 ${item.passed ? 'text-success-fg' : 'text-danger-fg'}`} />
            <span className="min-w-0 flex-1">
              <span className="sr-only">{item.passed ? passedLabel : failedLabel}: </span>
              <span className={item.passed ? 'text-fg' : 'font-medium text-danger-fg'}>{item.label}</span>
              {item.detail && <span className="block text-xs text-subtle">{item.detail}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
