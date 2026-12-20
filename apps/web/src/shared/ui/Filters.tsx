// The row under a page's header bar: a search field, filter chips, and view controls at the end.
// It scrolls sideways on a phone instead of wrapping, unless `wrap` asks it to wrap there too (when its controls must
// all stay in reach).

import type { ReactNode } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { Menu, type MenuTriggerProps } from './Menu.tsx';

interface FilterBarProps {
  children: ReactNode;
  /** View controls, pushed to the end edge. */
  end?: ReactNode;
  /** Wrap on a phone too, instead of scrolling sideways. */
  wrap?: boolean;
  className?: string;
}

export function FilterBar({ children, end, wrap = false, className = '' }: FilterBarProps) {
  return (
    <div className={`no-print no-scrollbar flex items-center gap-2 border-b border-line px-3 py-2 relative ${wrap ? 'flex-wrap' : 'max-md:overflow-x-auto md:flex-wrap'} md:px-5 md:py-2.5 ${className}`}>
      {children}
      {end && <div className="ms-auto flex shrink-0 items-center gap-2">{end}</div>}
    </div>
  );
}

interface SearchFieldProps {
  /** Accessible name, e.g. "Search companies". */
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export function SearchField({ label, value, onChange, placeholder, className = '' }: SearchFieldProps) {
  return (
    <span className={`relative inline-flex shrink-0 items-center ${className}`}>
      <Search aria-hidden="true" size={14} className="pointer-events-none absolute start-[9px] text-subtle" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-[180px] min-w-0 rounded-control border border-line-strong bg-surface ps-[30px] pe-2.5 text-sm text-fg placeholder:text-subtle transition-colors transition-ui hover:border-subtle focus-visible:border-transparent focus-visible:outline-offset-0 md:h-8 md:w-60"
      />
    </span>
  );
}

export interface FilterOption {
  key: string;
  label: string;
}

interface FilterChipProps {
  /** What is filtered: "Market", "Owner". */
  label: string;
  /** The chosen value in words. Without it the chip is unset. */
  value?: string;
  /** Shows a small clear button on a set chip. Needs `clearLabel`. */
  onClear?: () => void;
  clearLabel?: string;
  /** A chip that opens something of its owner's. Ignored when `options` is given. */
  onClick?: () => void;
  /** Choices shown in a small menu under the chip. */
  options?: readonly FilterOption[];
  onSelect?: (key: string) => void;
}

const CHIP = 'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors transition-ui md:h-7';
const CHIP_UNSET = 'border-dashed border-line-strong text-muted hover:bg-hover hover:text-fg';
const CHIP_SET = 'border-solid border-primary-line bg-primary-soft text-link';

/** Dashed and grey while unset ("+ Market"); solid blue with its value once set ("Market: India"). */
export function FilterChip({ label, value, onClear, clearLabel, onClick, options, onSelect }: FilterChipProps) {
  const set = value !== undefined && value !== '';
  const content = set
    ? <><span className="font-normal">{label}:</span><bdi>{value}</bdi></>
    : <><Plus aria-hidden="true" size={13} />{label}</>;
  const chipClass = `${CHIP} ${set ? CHIP_SET : CHIP_UNSET} ${set && onClear ? 'rounded-e-none border-e-0 pe-1.5' : ''}`;
  const chip = (props?: MenuTriggerProps) => <button type="button" onClick={onClick} {...props} className={chipClass}>{content}</button>;

  return (
    <span className="inline-flex shrink-0 items-center">
      {options
        ? <Menu label={label} items={options.map((option) => ({ ...option, onSelect: () => onSelect?.(option.key) }))} trigger={(props) => chip(props)} />
        : chip()}
      {set && onClear && (
        <button type="button" aria-label={clearLabel} onClick={onClear} className={`${CHIP} ${CHIP_SET} rounded-s-none border-s-0 ps-1 pe-2 hover:text-fg`}>
          <X aria-hidden="true" size={13} />
        </button>
      )}
    </span>
  );
}
