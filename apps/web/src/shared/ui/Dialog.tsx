// Native <dialog> modal and side sheet: built-in focus trap + Esc; focus returns to the opener on close.

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { IconButton } from './Button.tsx';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  variant?: 'modal' | 'sheet';
  /** Tailwind max-width class of a modal. */
  width?: string;
}

export function Dialog({ open, onClose, title, description, children, footer, variant = 'modal', width = 'max-w-lg' }: DialogProps) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement;
      dialog.showModal();
      // React's autoFocus runs before the dialog is open, so the target is marked with data-autofocus instead.
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
    if (!open && dialog.open) {
      dialog.close();
      if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus();
    }
  }, [open]);

  const isSheet = variant === 'sheet';
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the click closes on the backdrop only; the keyboard way out is Escape (onCancel)
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={`ui-dialog ${isSheet ? 'ui-sheet' : ''}`}
      // React hands a dialog's cancel (Escape) to the dialogs around it too: only the one that was cancelled closes.
      onCancel={(event) => {
        event.preventDefault();
        if (event.target === ref.current) onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className={`flex flex-col bg-surface text-fg shadow-e3 animate-rise ${isSheet ? 'h-full' : `w-[calc(100vw-2rem)] ${width} max-h-[85dvh] rounded-[16px]`}`}>
          <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
            <div>
              <h2 id={titleId} className="text-[18px] font-semibold">{title}</h2>
              {description && <p id={descriptionId} className="mt-1 text-sm text-muted">{description}</p>}
            </div>
            <IconButton icon={X} label={t('common.close')} onClick={onClose} />
          </header>
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3 sm:px-6">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
