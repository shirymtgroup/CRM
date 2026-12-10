// Phone layout: the bottom tab bar (four destinations and "More") and the "More" sheet with the full navigation.
// The phone's top bar is the shell's header bar itself (see AppShell).

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu as MenuIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { CountBadge, Dialog } from '@/shared/ui/index.ts';
import { NavGroups, useActiveDestination } from './NavGroups.tsx';
import { SidebarFooter, type Account } from './SidebarParts.tsx';
import { NAV_ITEMS } from './navigation.ts';
import { useNavCounts } from './useNavCounts.ts';

const MOBILE_ITEMS = NAV_ITEMS.filter((item) => item.mobile);
const TAB = 'relative flex h-[58px] flex-col items-center justify-center gap-[3px] text-2xs';

export function MobileBars({ account }: { account: Account }) {
  const { t } = useI18n();
  const counts = useNavCounts();
  const active = useActiveDestination();
  const [moreOpen, setMoreOpen] = useState(false);
  const inMore = active !== undefined && !MOBILE_ITEMS.some((item) => item.to === active);
  const close = () => setMoreOpen(false);
  return (
    <>
      <nav aria-label={t('nav.tabs')} style={{ gridTemplateColumns: `repeat(${MOBILE_ITEMS.length + 1}, minmax(0, 1fr))` }} className="no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {MOBILE_ITEMS.map((item) => {
          const Icon = item.icon;
          const count = item.count ? counts[item.count] : 0;
          const current = active === item.to;
          return (
            <Link key={item.to} to={item.to} aria-current={current ? 'page' : undefined} className={`${TAB} ${current ? 'font-semibold text-primary' : 'font-medium text-subtle'}`}>
              <Icon aria-hidden="true" size={20} />
              {t(item.key)}
              {count > 0 && <CountBadge count={count} label={t('nav.countLabel', { count })} className="absolute start-[calc(50%+6px)] top-1.5" />}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" aria-expanded={moreOpen} className={`${TAB} ${inMore ? 'font-semibold text-primary' : 'font-medium text-subtle'}`}>
          <MenuIcon aria-hidden="true" size={20} />{t('nav.more')}
        </button>
      </nav>
      <Dialog open={moreOpen} onClose={close} title={t('nav.more')} variant="sheet">
        <div className="flex min-h-full flex-col">
          <NavGroups variant="full" onNavigate={close} />
          <SidebarFooter variant="full" account={account} onNavigate={close} />
        </div>
      </Dialog>
    </>
  );
}
