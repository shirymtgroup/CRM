// The box above a timeline: pick what you are recording (note, call, e-mail…), write it, save with Ctrl/⌘+Enter.
// One line until it is focused or holds text.

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Button } from './Button.tsx';

export interface ComposerMode<Key extends string = string> {
  key: Key;
  label: string;
  icon?: LucideIcon;
}

interface ComposerProps<Key extends string> {
  modes: readonly ComposerMode<Key>[];
  mode: Key;
  onModeChange: (mode: Key) => void;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  onSubmit: () => void;
  submitLabel: string;
  busy?: boolean;
  /** Chips beside the save button: the person, the time. */
  chips?: ReactNode;
  /** Accessible name of the box and its text field. */
  label: string;
  className?: string;
}

export function Composer<Key extends string>({
  modes, mode, onModeChange, value, onChange, placeholder, onSubmit, submitLabel, busy = false, chips, label, className = '',
}: ComposerProps<Key>) {
  const [focused, setFocused] = useState(false);
  const open = focused || value !== '';
  const empty = value.trim() === '';

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !empty && !busy) {
      event.preventDefault();
      onSubmit();
    }
  }

  return (
    <div
      role="group"
      aria-label={label}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      className={`rounded-card border border-line-strong bg-surface shadow-e1 ${className}`}
    >
      {open && (
        <div role="radiogroup" aria-label={label} className="no-scrollbar flex gap-4 relative overflow-x-auto border-b border-line px-3">
          {modes.map((item) => {
            const selected = item.key === mode;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onModeChange(item.key)}
                className={`-mb-px inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 text-xs transition-colors transition-ui ${selected ? 'border-primary font-semibold text-fg' : 'border-transparent font-medium text-muted hover:text-fg'}`}
              >
                {Icon && <Icon aria-hidden="true" size={14} />}
                {item.label}
              </button>
            );
          })}
        </div>
      )}
      <textarea
        dir="auto"
        aria-label={label}
        placeholder={placeholder}
        rows={open ? 3 : 1}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        className="align-parent block w-full resize-none bg-transparent px-3 py-2.5 text-sm text-fg outline-none placeholder:text-subtle"
      />
      {open && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-2.5 py-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{chips}</div>
          <Button size="sm" kbd="Ctrl Enter" loading={busy} disabled={empty} onClick={onSubmit}>{submitLabel}</Button>
        </div>
      )}
    </div>
  );
}
