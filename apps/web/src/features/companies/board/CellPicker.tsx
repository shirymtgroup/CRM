// The picker a board cell opens: a WAI-ARIA listbox under its trigger (above it when there is no room below), drawn
// over everything so a table cell or a scroll box cannot cut it off. Arrows, Home and End move, Enter or Space picks,
// Escape closes; focus goes back to the trigger, or to the trigger that replaced it when the row moved to another
// group (found by `focusKey`). With `multiple` it stays open and each choice toggles.

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import type { Swatch } from './display.ts';

export interface PickerOption {
  value: string;
  label: string;
  /** A coloured choice (a status): the fill and the colour of its label. */
  swatch?: Swatch;
  /** Something drawn before the label (an avatar). */
  lead?: ReactNode;
  disabled?: boolean;
  /** Why a choice is disabled, read out with it. */
  hint?: string;
}

export interface PickerTriggerProps {
  ref: Ref<HTMLButtonElement>;
  'aria-haspopup': 'listbox';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
  'data-focus-key': string | undefined;
  onClick: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

interface CellPickerProps {
  /** Names the list: "Status of Arava Agritech". */
  label: string;
  options: readonly PickerOption[];
  /** The values chosen now. */
  selected: readonly string[];
  multiple?: boolean;
  onPick: (value: string) => void;
  trigger: (props: PickerTriggerProps, open: boolean) => ReactNode;
  /** Identifies the trigger across re-renders, e.g. "status-7". */
  focusKey?: string;
}

const GAP = 4;
const MARGIN = 8;

export function CellPicker({ label, options, selected, multiple = false, onPick, trigger, focusKey }: CellPickerProps) {
  const listId = useId();
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const optionNodes = () => Array.from(list.current?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])') ?? []);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (!returnFocus) return;
    const key = focusKey;
    const target = button;
    // A pick can move the row to another group, which draws a new trigger: find it once React has drawn it.
    const refocus = () => {
      if (target?.isConnected) target.focus();
      else if (key !== undefined) document.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)?.focus();
    };
    window.setTimeout(refocus, 0);
    // And once more if the first trigger went away after it took the focus back.
    window.setTimeout(() => {
      if (document.activeElement === null || document.activeElement === document.body) refocus();
    }, 120);
  }

  // Place the list under the trigger, at its start edge; above it when it does not fit below.
  useLayoutEffect(() => {
    const node = list.current;
    if (!open || !button || !node) return;
    const box = button.getBoundingClientRect();
    const height = node.offsetHeight;
    const rtl = getComputedStyle(button).direction === 'rtl';
    const below = box.bottom + GAP + height <= window.innerHeight - MARGIN || box.top - GAP - height < MARGIN;
    node.style.top = `${below ? box.bottom + GAP : box.top - GAP - height}px`;
    if (rtl) node.style.right = `${Math.max(MARGIN, window.innerWidth - box.right)}px`;
    else node.style.left = `${Math.max(MARGIN, box.left)}px`;
    node.style.minWidth = `${Math.max(176, box.width)}px`;
    node.style.visibility = 'visible';
  }, [open, button]);

  useEffect(() => {
    if (!open) return undefined;
    const chosen = list.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]:not([aria-disabled="true"])');
    (chosen ?? optionNodes()[0])?.focus();
    function onPointerDown(event: MouseEvent) {
      const target = event.target instanceof Node ? event.target : null;
      if (target && !list.current?.contains(target) && !button?.contains(target)) setOpen(false);
    }
    // The list is placed once; when the trigger moves away from under it (the board scrolled, the window changed
    // size) it closes. A scroll event that arrives late, for a scroll that ended before the list opened, moved nothing.
    const openedAt = button?.getBoundingClientRect();
    function onScroll(event: Event) {
      if (event.target instanceof Node && list.current?.contains(event.target)) return;
      const now = button?.getBoundingClientRect();
      if (!openedAt || !now || Math.abs(now.top - openedAt.top) > 1 || Math.abs(now.left - openedAt.left) > 1) setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, button]);

  function pick(option: PickerOption) {
    if (option.disabled) return;
    if (!multiple) close(true);
    onPick(option.value);
  }

  function onListKeyDown(event: KeyboardEvent) {
    const nodes = optionNodes();
    const index = nodes.findIndex((node) => node === document.activeElement);
    const focusAt = (next: number) => nodes[(next + nodes.length) % nodes.length]?.focus();
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusAt(index + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusAt(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusAt(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusAt(nodes.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const value = (document.activeElement as HTMLElement | null)?.dataset.value;
      const option = options.find((item) => item.value === value);
      if (option) pick(option);
    }
  }

  const triggerProps: PickerTriggerProps = {
    ref: setButton,
    'aria-haspopup': 'listbox',
    'aria-expanded': open,
    'aria-controls': open ? listId : undefined,
    'data-focus-key': focusKey,
    onClick: () => setOpen((wasOpen) => !wasOpen),
    onKeyDown: (event) => {
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !open) {
        event.preventDefault();
        setOpen(true);
      }
    },
  };

  return (
    <>
      {trigger(triggerProps, open)}
      {open && createPortal(
        <div
          ref={list}
          id={listId}
          role="listbox"
          aria-label={label}
          aria-multiselectable={multiple ? 'true' : undefined}
          tabIndex={-1}
          onKeyDown={onListKeyDown}
          style={{ visibility: 'hidden' }}
          className="animate-fade fixed z-50 flex max-h-80 max-w-80 flex-col gap-1 overflow-auto rounded-card border border-line bg-raised p-1.5 shadow-e3"
        >
          {options.map((option) => {
            const chosen = selected.includes(option.value);
            const look: CSSProperties | undefined = option.swatch ? { background: option.swatch.fill, color: option.swatch.ink } : undefined;
            return (
              <div
                key={option.value}
                role="option"
                tabIndex={-1}
                data-value={option.value}
                aria-selected={chosen}
                aria-disabled={option.disabled ? 'true' : undefined}
                title={option.hint}
                onClick={() => pick(option)}
                onKeyDown={() => undefined}
                style={look}
                className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-control px-2.5 text-sm font-medium md:min-h-8 ${
                  option.swatch ? 'justify-center hover:brightness-95 focus-visible:brightness-95' : 'text-fg hover:bg-hover focus-visible:bg-hover'
                } ${option.disabled ? 'cursor-not-allowed opacity-45' : ''}`}
              >
                {option.lead}
                <span className="min-w-0 truncate"><bdi>{option.label}</bdi></span>
                {option.hint && <span className="sr-only">{`(${option.hint})`}</span>}
                {chosen && <Check aria-hidden="true" size={14} className={option.swatch ? '' : 'ms-auto text-primary'} />}
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
