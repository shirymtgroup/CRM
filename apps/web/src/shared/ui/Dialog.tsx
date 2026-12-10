// Native <dialog> as a modal or a modal side panel: built-in focus trap + Esc; focus returns to the opener on close.
// For a panel that leaves the page behind it usable, see SidePanel.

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
  /** `sheet`: a panel on the end edge, as high as the window. */
  variant?: 'modal' | 'sheet';
  /** Tailwind max-width class of a modal. */
  width?: string;
  /** `top`: opens near the top of the window (the command palette). */
  placement?: 'center' | 'top';
  /** `none`: no header, padding or footer; the title only names the dialog. The children draw everything. */
  chrome?: 'full' | 'none';
}

export function Dialog({
  open, onClose, title, description, children, footer, variant = 'modal', width = 'max-w-[520px]', placement = 'center', chrome = 'full',
}: DialogProps) {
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
  const bare = chrome === 'none';
  const box = isSheet
    ? 'h-full border-s border-line animate-panel'
    : `w-[calc(100vw-1.5rem)] ${width} max-h-[85dvh] rounded-panel animate-rise`;
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the click closes on the backdrop only; the keyboard way out is Escape (onCancel)
    <dialog
      ref={ref}
      aria-labelledby={bare ? undefined : titleId}
      aria-label={bare ? title : undefined}
      aria-describedby={description && !bare ? descriptionId : undefined}
      className={`ui-dialog ${isSheet ? 'ui-sheet' : ''} ${placement === 'top' && !isSheet ? 'ui-top' : ''}`}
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
        <div className={`flex flex-col overflow-hidden bg-raised text-fg shadow-e3 ${box}`}>
          {bare ? children : (
            <>
              <header className="flex items-start gap-3 px-5 pb-1 pt-4">
                <div className="min-w-0 flex-1">
                  <h2 id={titleId} className="text-xl font-bold text-fg">{title}</h2>
                  {description && <p id={descriptionId} className="mt-1 text-sm text-muted">{description}</p>}
                </div>
                <IconButton icon={X} label={t('common.close')} onClick={onClose} className="-me-2 -mt-1" />
              </header>
              <div className="relative flex-1 overflow-y-auto px-5 py-3">{children}</div>
              {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-sunken px-5 py-3">{footer}</footer>}
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
