// A panel on the end edge of the content sheet: a quick view of a record or a short task. Not modal: the list behind
// it stays usable. Escape closes it; focus moves in when it opens and back to the opener when it closes.
// Its nearest positioned ancestor (the content sheet) bounds it; on a phone it covers the screen. On wider screens the
// user can drag its start edge to change its width, remembered for every side panel.

import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { IconButton } from './Button.tsx';
import { ResizeHandle, paneWidthStyle, usePaneWidth } from './Resizer.tsx';

interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Makes the title a link to the record it names. */
  titleTo?: string;
  children?: ReactNode;
  /** Buttons pinned under the body. */
  footer?: ReactNode;
  /** Icon buttons in the header, before the close button ("Open full page"). */
  actions?: ReactNode;
}

export function SidePanel({ open, onClose, title, titleTo, children, footer, actions }: SidePanelProps) {
  const { t } = useI18n();
  const panel = useRef<HTMLElement>(null);
  const pane = usePaneWidth({ key: 'side-panel', min: 360, max: 960 });
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    panel.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // A dialog or a menu above the panel takes Escape first.
      if (document.querySelector('dialog[open]')) return;
      const inside = event.target instanceof Node && panel.current?.contains(event.target);
      if (inside || event.target === document.body) latestClose.current();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <aside
      ref={panel}
      aria-label={title}
      tabIndex={-1}
      style={paneWidthStyle('--panel-w', pane.width)}
      className="animate-panel absolute inset-y-0 end-0 z-20 flex w-[min(var(--panel-w,520px),100%)] flex-col border-s border-line bg-raised shadow-e3 outline-none max-md:fixed max-md:inset-0 max-md:z-50 max-md:w-full max-md:border-0"
    >
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-4 py-2">
        <h2 className="min-w-0 flex-1 truncate text-md font-semibold text-fg">{titleTo ? <Link to={titleTo} className="hover:text-link hover:underline"><bdi>{title}</bdi></Link> : title}</h2>
        {actions}
        <IconButton icon={X} label={t('common.close')} onClick={onClose} />
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-4 relative overflow-auto p-4">{children}</div>
      <ResizeHandle pane={pane} paneRef={panel} edge="start" className="max-md:hidden" />
      {footer && <footer className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</footer>}
    </aside>
  );
}
