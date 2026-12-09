// App shell: skip link, grouped sidebar (full from 1280px, icon rail from 768px), phone top bar and bottom tab bar,
// offline banner, command palette (Ctrl/⌘+K, "/"), shortcuts ("?", "g …"), and the live-update subscription.

import { Suspense, useEffect, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useRealtimeInvalidation } from '@/shared/supabase/index.ts';
import { Skeleton, useHotkeys, useOnline, type HotkeyBindings } from '@/shared/ui/index.ts';
import { CommandPalette } from './CommandPalette.tsx';
import { MobileBars } from './MobileBars.tsx';
import { NavGroups } from './NavGroups.tsx';
import { ShortcutsDialog } from './ShortcutsDialog.tsx';
import { Brand, SearchButton, SidebarFooter } from './SidebarParts.tsx';
import { NAV_ITEMS } from './navigation.ts';

function Sidebar({ compact, onSearch, onShortcuts }: { compact: boolean; onSearch: () => void; onShortcuts: () => void }) {
  return (
    <>
      <Brand compact={compact} />
      <SearchButton compact={compact} onSearch={onSearch} />
      <NavGroups compact={compact} />
      <SidebarFooter compact={compact} onShortcuts={onShortcuts} />
    </>
  );
}

export function AppShell() {
  const { t } = useI18n();
  const online = useOnline();
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const openPalette = () => setPaletteOpen(true);
  const openShortcuts = () => setShortcutsOpen(true);

  useRealtimeInvalidation();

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
  for (const item of NAV_ITEMS) {
    if (item.hotkey) navHotkeys[item.hotkey] = () => { void navigate(item.to); };
  }
  useHotkeys({ '/': openPalette, '?': openShortcuts, ...navHotkeys });

  return (
    <div className="min-h-full md:flex">
      <a href="#main" className="sr-only z-50 rounded bg-primary px-3 py-2 text-on-primary focus:not-sr-only focus:fixed focus:start-3 focus:top-3">{t('app.skipToContent')}</a>

      {/* Both layouts are in the page; CSS shows the one that fits the width. */}
      <aside className="no-print hidden bg-sidebar px-3 py-5 md:sticky md:top-0 md:flex md:h-screen md:w-[72px] md:shrink-0 md:flex-col md:overflow-y-auto xl:w-[248px]">
        <div className="contents xl:hidden"><Sidebar compact onSearch={openPalette} onShortcuts={openShortcuts} /></div>
        <div className="hidden xl:contents"><Sidebar compact={false} onSearch={openPalette} onShortcuts={openShortcuts} /></div>
      </aside>

      <MobileBars onSearch={openPalette} />

      <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 pb-24 pt-5 outline-none sm:px-6 md:pb-10 md:pt-8 xl:px-10">
        <div className="mx-auto max-w-[1200px]">
          {!online && (
            <div role="status" className="no-print mb-4 flex items-center gap-2 rounded-[6px] bg-signal-soft px-3 py-2 text-sm text-signal-fg">
              <WifiOff aria-hidden="true" size={16} />{t('app.offline')}
            </div>
          )}
          {/* Screens are code-split: the shell stays put while a screen's code loads. */}
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-9 w-72" /><Skeleton className="h-64 rounded-[10px]" /></div>}>
            <Outlet />
          </Suspense>
        </div>
      </main>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
