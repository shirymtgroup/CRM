// Dropdown menu for "more" actions and filter chips: WAI-ARIA menu with roving focus, Home/End, type-ahead.
// Escape closes it and returns focus to the trigger; a click elsewhere closes it.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { buttonClasses } from './Button.tsx';

export interface MenuItem {
  key: string;
  label: string;
  icon?: LucideIcon;
  /** A destructive choice: red text. */
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

/** Spread on the element that opens the menu (a button). */
export interface MenuTriggerProps {
  ref: Ref<HTMLButtonElement>;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
  onClick: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

interface MenuProps {
  /** Names the menu; also the text of the default trigger button. */
  label: string;
  items: readonly MenuItem[];
  /** A custom trigger. Without it, a secondary button showing `label`. */
  trigger?: (props: MenuTriggerProps, open: boolean) => ReactNode;
  /** Which edge of the trigger the menu lines up with. */
  align?: 'start' | 'end';
  /** Opens above the trigger, for one at the bottom of the window. */
  above?: boolean;
  className?: string;
}

const TYPE_AHEAD_RESET_MS = 600;

export function Menu({ label, items, trigger, align = 'start', above = false, className = '' }: MenuProps) {
  const menuId = useId();
  const root = useRef<HTMLSpanElement>(null);
  // The trigger is kept in state, not in a ref object: it is handed to the owner's render function.
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false);

  const itemButtons = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? []);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) button?.focus();
  }

  // Focus the first choice when the menu opens.
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event: MouseEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  function onMenuKeyDown(event: KeyboardEvent) {
    const buttons = itemButtons();
    const index = buttons.findIndex((item) => item === document.activeElement);
    const focusAt = (next: number) => buttons[(next + buttons.length) % buttons.length]?.focus();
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
      focusAt(buttons.length - 1);
    } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Type-ahead: letters typed quickly one after another form a prefix.
      const now = event.timeStamp;
      typed.current = { text: now - typed.current.at > TYPE_AHEAD_RESET_MS ? event.key : typed.current.text + event.key, at: now };
      const prefix = typed.current.text.toLowerCase();
      buttons.find((item) => item.textContent.trim().toLowerCase().startsWith(prefix))?.focus();
    }
  }

  const triggerProps: MenuTriggerProps = {
    ref: setButton,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    onClick: () => setOpen((wasOpen) => !wasOpen),
    onKeyDown: (event) => {
      if (event.key === 'ArrowDown' && !open) {
        event.preventDefault();
        setOpen(true);
      }
    },
  };

  return (
    <span ref={root} className={`relative inline-flex ${className}`}>
      {trigger ? trigger(triggerProps, open) : (
        <button type="button" {...triggerProps} className={buttonClasses({ variant: 'secondary' })}>
          {label}
          <ChevronDown aria-hidden="true" size={14} className="text-subtle" />
        </button>
      )}
      {open && (
        <div
          ref={list}
          id={menuId}
          role="menu"
          aria-label={label}
          tabIndex={-1}
          onKeyDown={onMenuKeyDown}
          className={`animate-fade absolute z-40 min-w-44 max-w-72 rounded-card border border-line bg-raised p-1 shadow-e2 ${align === 'end' ? 'end-0' : 'start-0'} ${above ? 'bottom-full mb-1' : 'top-full mt-1'}`}
        >
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-disabled={item.disabled ? 'true' : undefined}
                onClick={() => {
                  if (item.disabled) return;
                  close(true);
                  item.onSelect();
                }}
                className={`flex min-h-10 w-full items-center gap-2 rounded-control px-2 text-start text-sm md:min-h-8 ${
                  item.disabled ? 'cursor-not-allowed opacity-45' : 'hover:bg-hover focus-visible:bg-hover'
                } ${item.danger ? 'text-danger-fg' : 'text-fg'}`}
              >
                {Icon && <Icon aria-hidden="true" size={15} className={`shrink-0 ${item.danger ? '' : 'text-subtle'}`} />}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </span>
  );
}
