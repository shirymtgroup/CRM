// Phone layout: a top bar (logo, search, language), a bottom tab bar, and a "More" sheet with the full navigation.

import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Menu as MenuIcon, Search } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { CountBadge, Dialog } from '@/shared/ui/index.ts';
import { NavGroups } from './NavGroups.tsx';
import { LanguageButton, SidebarFooter } from './SidebarParts.tsx';
import { NAV_ITEMS } from './navigation.ts';
import { useNavCounts } from './useNavCounts.ts';

const MOBILE_ITEMS = NAV_ITEMS.filter((item) => item.mobile);

export function MobileBars({ onSearch }: { onSearch: () => void }) {
  const { t } = useI18n();
  const counts = useNavCounts();
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <>
      <header className="no-print sticky top-0 z-30 flex items-center justify-between bg-sidebar px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-sidebar-fg md:hidden">
        <div className="flex items-center gap-2"><img src="/icon.svg" alt="" className="h-7 w-7 rounded" /><span className="font-bold">YMT Group</span></div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={onSearch} aria-label={t('palette.title')} className="flex h-11 w-11 items-center justify-center rounded-md hover:bg-sidebar-active"><Search aria-hidden="true" size={20} /></button>
          <LanguageButton />
        </div>
      </header>
      <nav aria-label={t('nav.main')} style={{ gridTemplateColumns: `repeat(${MOBILE_ITEMS.length + 1}, minmax(0, 1fr))` }} className="no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {MOBILE_ITEMS.map((item) => {
          const Icon = item.icon;
          const count = item.count ? counts[item.count] : 0;
          return (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? 'font-semibold text-link' : 'text-muted'}`}>
              <Icon aria-hidden="true" size={21} />
              {t(item.key)}
              {count > 0 && <span className="absolute top-1 start-1/2 ms-2"><CountBadge count={count} label={t('nav.countLabel', { count })} /></span>}
            </NavLink>
          );
        })}
        <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" aria-expanded={moreOpen} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] text-muted">
          <MenuIcon aria-hidden="true" size={21} />{t('nav.more')}
        </button>
      </nav>
      <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title={t('nav.more')} variant="sheet">
        <div className="-m-5 flex min-h-full flex-col bg-sidebar p-4">
          <NavGroups compact={false} onNavigate={() => setMoreOpen(false)} />
          <div className="mt-6"><SidebarFooter compact={false} /></div>
        </div>
      </Dialog>
    </>
  );
}
