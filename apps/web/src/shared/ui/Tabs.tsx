// WAI-ARIA tabs: roving focus, arrow keys (mirrored in RTL), Home/End. Underline tabs, 40px high.

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '@/shared/i18n/index.ts';

export interface Tab<Key extends string = string> {
  key: Key;
  label: ReactNode;
  count?: number;
  /** Something among the counted ones waits for the person: the count is amber. */
  attention?: boolean;
}

interface TabsProps<Key extends string> {
  tabs: readonly Tab<Key>[];
  active: Key;
  onChange: (key: Key) => void;
  /** Accessible name of the tab list. */
  label: string;
  children: ReactNode;
  sticky?: boolean;
  /** On a flush page: keeps the tabs off the edge of the sheet, in line with the filter bar. */
  inset?: boolean;
}

export function Tabs<Key extends string>({ tabs, active, onChange, label, children, sticky = false, inset = false }: TabsProps<Key>) {
  const { dir } = useI18n();
  const baseId = useId();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const index = tabs.findIndex((tab) => tab.key === active);
  if (index === -1) throw new Error(`Active tab "${active}" is not in tabs`);

  function focusTab(nextIndex: number) {
    const tab = tabs[(nextIndex + tabs.length) % tabs.length];
    if (!tab) return;
    onChange(tab.key);
    buttons.current.get(tab.key)?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const moves: Record<string, number> = { [forward]: index + 1, [backward]: index - 1, Home: 0, End: tabs.length - 1 };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    focusTab(next);
  }

  return (
    <div className="min-w-0">
      {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus -- focus sits on the tabs (roving tabindex); their key presses bubble up to here */}
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={`no-print no-scrollbar flex gap-5 relative overflow-x-auto border-b border-line ${inset ? '' : 'mb-4'} ${sticky ? 'sticky top-0 z-10 bg-surface' : ''} ${inset ? 'px-3 md:px-5' : ''}`}>
        {tabs.map((tab) => {
          const selected = tab.key === active;
          return (
            <button
              key={tab.key}
              ref={(element) => {
                if (element) buttons.current.set(tab.key, element);
                else buttons.current.delete(tab.key);
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.key}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.key)}
              className={`-mb-px inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 text-sm transition-colors transition-ui ${selected ? 'border-primary font-semibold text-fg' : 'border-transparent font-medium text-muted hover:text-fg'}`}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && <span className={`tabular h-[18px] min-w-5 rounded-full px-1.5 text-center text-2xs font-semibold leading-[18px] ring-1 ring-inset ${tab.attention ? 'bg-signal-soft text-signal-fg ring-signal-line' : 'bg-sunken text-muted ring-line'}`}>{tab.count}</span>}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${active}`} tabIndex={0} className="animate-fade focus-visible:outline-offset-4">
        {children}
      </div>
    </div>
  );
}
