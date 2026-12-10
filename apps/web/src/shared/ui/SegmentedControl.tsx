// A sunken track with one raised segment: 2–4 exclusive views of the same content (table / board, to review / decided).
// A radio group: arrow keys move the choice (mirrored in right-to-left), Home/End jump.

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';

export interface SegmentOption<Key extends string = string> {
  key: Key;
  label: ReactNode;
  icon?: LucideIcon;
  count?: number;
}

interface SegmentedControlProps<Key extends string> {
  options: readonly SegmentOption<Key>[];
  value: Key;
  onChange: (key: Key) => void;
  /** Accessible name of the group. */
  label: string;
  className?: string;
}

export function SegmentedControl<Key extends string>({ options, value, onChange, label, className = '' }: SegmentedControlProps<Key>) {
  const { dir } = useI18n();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const index = options.findIndex((option) => option.key === value);

  function choose(nextIndex: number) {
    const option = options[(nextIndex + options.length) % options.length];
    if (!option) return;
    onChange(option.key);
    buttons.current.get(option.key)?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const moves: Record<string, number> = { [forward]: index + 1, ArrowDown: index + 1, [backward]: index - 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    choose(next);
  }

  return (
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- focus sits on the radios (roving tabindex); their key presses bubble up to here
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={`inline-flex shrink-0 rounded-tile bg-sunken p-0.5 ring-1 ring-inset ring-line ${className}`}>
      {options.map((option, optionIndex) => {
        const checked = option.key === value;
        const Icon = option.icon;
        return (
          <button
            key={option.key}
            ref={(element) => {
              if (element) buttons.current.set(option.key, element);
              else buttons.current.delete(option.key);
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            // Without a valid value the first segment takes the tab stop.
            tabIndex={checked || (index === -1 && optionIndex === 0) ? 0 : -1}
            onClick={() => onChange(option.key)}
            className={`inline-flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-control px-2.5 text-xs transition-colors transition-ui md:h-[26px] ${
              checked ? 'bg-surface font-semibold text-fg shadow-e1 ring-1 ring-line' : 'font-medium text-muted hover:text-fg'
            }`}
          >
            {Icon && <Icon aria-hidden="true" size={14} />}
            {option.label}
            {option.count !== undefined && option.count > 0 && <span className="tabular text-2xs font-semibold text-subtle">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
