// WAI-ARIA tabs: roving focus, arrow keys (mirrored in RTL), Home/End.

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '@/shared/i18n/index.ts';

export interface Tab<Key extends string = string> {
  key: Key;
  label: ReactNode;
  count?: number;
}

interface TabsProps<Key extends string> {
  tabs: readonly Tab<Key>[];
  active: Key;
  onChange: (key: Key) => void;
  /** Accessible name of the tab list. */
  label: string;
  children: ReactNode;
  sticky?: boolean;
}

export function Tabs<Key extends string>({ tabs, active, onChange, label, children, sticky = false }: TabsProps<Key>) {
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
    <>
      {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus -- focus sits on the tabs (roving tabindex); their key presses bubble up to here */}
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={`no-print mb-6 flex gap-1 overflow-x-auto border-b border-line ${sticky ? 'sticky top-14 z-20 bg-canvas/95 backdrop-blur md:top-0' : ''}`}>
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
              className={`-mb-px inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors transition-ui ${selected ? 'border-link text-fg' : 'border-transparent text-muted hover:text-fg'}`}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && <span className="tabular rounded-full bg-sunken px-1.5 text-xs">{tab.count}</span>}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${active}`} tabIndex={0} className="animate-fade focus-visible:outline-offset-4">
        {children}
      </div>
    </>
  );
}
