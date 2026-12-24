// AppFrame: a quiet sidebar on the canvas and one content sheet beside it.
//
// - Wide (above 1180px): sidebar with names, which the person can collapse to the icon rail ("[" or the round button on
//   its edge; remembered in this browser). Compact (768–1180): icon rail. Phone: no sidebar, a tab bar instead.
// - The sheet's header bar belongs to the shell; a screen fills it through <PageHeader> (title slot, actions slot).
//   On a phone the same bar is the sticky top bar, with the logo and the search button around the title.
// - The body is a centred, padded column unless the screen asks for the whole sheet with <PageBody layout="flush">.
// - Also here: skip link, offline line, command palette (Ctrl/⌘+K, "/"), shortcuts ("?", "g …").
// It knows nothing about sign-in or the database (AppShell wires those in), so Storybook can show it.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, WifiOff } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { PageSlotsProvider, useHotkeys, useOnline, type HotkeyBindings, type PageSlots } from '@/shared/ui/index.ts';
import { CommandPalette } from './CommandPalette.tsx';
import { MobileBars } from './MobileBars.tsx';
import { NavGroups } from './NavGroups.tsx';
import { ShortcutsDialog } from './ShortcutsDialog.tsx';
import { Brand, CollapseButton, SearchButton, SidebarFooter, type Account } from './SidebarParts.tsx';
import { NAV_ITEMS } from './navigation.ts';
import { useSidebarCollapsed } from './useSidebarCollapsed.ts';

// The body's own padding and width give way when the screen's root is a flush or wide <PageBody>.
const BODY = 'mx-auto max-w-[1180px] px-3 py-4 md:p-6 has-[>[data-page=wide]]:max-w-none '
  + 'has-[>[data-page=flush]]:max-w-none has-[>[data-page=flush]]:p-0 md:has-[>[data-page=flush]]:h-full';

interface AppFrameProps {
  account: Account;
  /** The current screen. */
  children: ReactNode;
}

export function AppFrame({ account, children }: AppFrameProps) {
  const { t } = useI18n();
  const online = useOnline();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const slots = useMemo<PageSlots>(() => ({ title: titleSlot, actions: actionsSlot }), [titleSlot, actionsSlot]);
  const openPalette = () => setPaletteOpen(true);
  const openShortcuts = () => setShortcutsOpen(true);
  const [sidebarCollapsed, toggleSidebar] = useSidebarCollapsed();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navHotkeys: HotkeyBindings = {};
  for (const item of NAV_ITEMS) navHotkeys[item.hotkey] = () => { void navigate(item.to); };
  useHotkeys({ '/': openPalette, '?': openShortcuts, '[': toggleSidebar, ...navHotkeys }, { fallback: true });

  return (
    <div data-sidebar={sidebarCollapsed ? 'collapsed' : undefined} className="min-h-dvh md:grid md:h-dvh md:grid-cols-[var(--sidebar-w)_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-50 rounded-control bg-primary px-3 py-2 text-on-primary focus:not-sr-only focus:fixed focus:start-3 focus:top-3">{t('app.skipToContent')}</a>

      <aside className="no-print relative hidden min-w-0 flex-col gap-1 px-2.5 pb-2.5 pt-3 md:flex">
        <Brand rail />
        <SearchButton onSearch={openPalette} />
        <NavGroups variant="rail" />
        <SidebarFooter variant="rail" account={account} onShortcuts={openShortcuts} />
        <CollapseButton collapsed={sidebarCollapsed} onToggle={toggleSidebar} />
      </aside>

      {/* The content sheet. `relative`: a SidePanel opens over its end edge. On a phone the window itself scrolls, so what
          sticks out sideways (a hidden tooltip near the edge) is cut here: it would make the whole page wider than the screen. */}
      <div className="relative flex min-h-dvh min-w-0 flex-col bg-surface max-md:overflow-x-clip pb-[calc(58px+env(safe-area-inset-bottom))] md:m-2 md:ms-0 md:min-h-0 md:overflow-hidden md:rounded-panel md:border md:border-line md:pb-0 md:shadow-e1">
        <header className="no-print sticky top-0 z-30 flex min-h-[52px] shrink-0 flex-wrap items-center gap-x-2 border-b border-line bg-surface/90 px-3 backdrop-blur md:static md:min-h-[var(--head-h)] md:gap-x-3 md:bg-transparent md:px-5 md:backdrop-blur-none">
          <img src="/brand/ymt-mark.svg" alt="" className="brand-mark-light h-[13px] w-[34px] shrink-0 md:hidden" />
          <img src="/brand/ymt-mark-dark.svg" alt="" className="brand-mark-dark h-[13px] w-[34px] shrink-0 md:hidden" />
          {/* On a phone the actions share the first row when there is room, and take a second one when there is not. */}
          <div ref={setTitleSlot} className="min-w-0 flex-1 max-md:max-w-[calc(100%-90px)] max-md:basis-auto" />
          <button type="button" onClick={openPalette} aria-label={t('palette.title')} className="-me-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-control text-muted md:hidden">
            <Search aria-hidden="true" size={19} />
          </button>
          <div ref={setActionsSlot} className="no-scrollbar flex items-center gap-2 empty:hidden relative max-md:max-w-full max-md:overflow-x-auto max-md:py-1.5" />
        </header>

        {!online && (
          <div role="status" className="no-print flex min-h-7 shrink-0 items-center gap-2 border-b border-signal-line bg-signal-soft px-3 py-1 text-xs font-medium text-signal-fg md:px-5">
            <WifiOff aria-hidden="true" size={14} className="shrink-0" />{t('app.offline')}
          </div>
        )}

        <main id="main" tabIndex={-1} className="min-h-0 flex-1 outline-none relative md:overflow-auto">
          <div className={BODY}>
            <PageSlotsProvider slots={slots}>{children}</PageSlotsProvider>
          </div>
        </main>
      </div>

      <MobileBars account={account} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} personId={account.id} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
