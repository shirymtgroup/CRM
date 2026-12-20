// The grouped navigation of the sidebar and of the phone's "More" sheet. One list in the page: below the `wide`
// width, or when the person collapses it, the sidebar is an icon rail: CSS (the `icon-rail:` variant) hides the names
// and shows them as tooltips instead.

import { Link, matchPath, useLocation } from 'react-router-dom';
import { useI18n } from '@/shared/i18n/index.ts';
import { CountBadge } from '@/shared/ui/index.ts';
import { DETAIL_ROUTES, NAV_GROUPS, NAV_ITEMS, type NavItem } from './navigation.ts';
import { useNavCounts } from './useNavCounts.ts';

/** The destination the current address belongs to: itself, or the parent of a detail page. */
export function useActiveDestination(): string | undefined {
  const { pathname } = useLocation();
  const detail = DETAIL_ROUTES.find((route) => matchPath(route.path, pathname));
  if (detail) return detail.parent;
  return NAV_ITEMS.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))?.to;
}

interface NavProps {
  /** `rail`: the sidebar, which shrinks to icons below the wide width. `full`: always with names (the phone's sheet). */
  variant: 'rail' | 'full';
  onNavigate?: () => void;
}

export function NavItemLink({ item, variant, onNavigate }: NavProps & { item: NavItem }) {
  const { t } = useI18n();
  const counts = useNavCounts();
  const active = useActiveDestination() === item.to;
  const count = item.count ? counts[item.count] : 0;
  const Icon = item.icon;
  const label = t(item.key);
  const rail = variant === 'rail';
  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={`group/nav relative flex items-center gap-2.5 rounded-control px-2.5 text-sm transition-colors transition-ui ${rail ? 'h-8 icon-rail:justify-center icon-rail:px-0' : 'h-11'} ${
        active ? 'bg-surface font-semibold text-fg shadow-e1 ring-1 ring-line' : 'font-medium text-muted hover:bg-fg/5 hover:text-fg'
      }`}
    >
      <Icon aria-hidden="true" size={16} className={`shrink-0 ${active ? 'text-primary' : ''}`} />
      <span className={`min-w-0 flex-1 truncate ${rail ? 'icon-rail:sr-only' : ''}`}>{label}</span>
      {count > 0 && <CountBadge count={count} label={t('nav.countLabel', { count })} className={rail ? 'icon-rail:absolute icon-rail:-top-1 icon-rail:end-0.5' : ''} />}
      {rail && (
        <span aria-hidden="true" data-tip={label} className="pointer-events-none absolute start-full top-1/2 z-50 ms-2 hidden -translate-y-1/2 whitespace-nowrap rounded-control bg-fg px-2 py-1 text-xs font-medium text-surface shadow-e2 before:content-[attr(data-tip)] icon-rail:group-hover/nav:block icon-rail:group-focus-visible/nav:block" />
      )}
    </Link>
  );
}

export function NavGroups({ variant, onNavigate }: NavProps) {
  const { t } = useI18n();
  const rail = variant === 'rail';
  return (
    <nav aria-label={t('nav.main')} className="flex flex-col">
      {NAV_GROUPS.map((group, index) => (
        <div key={group.key}>
          <div className={`label-caps px-2.5 pb-1 pt-3.5 text-2xs font-semibold text-subtle ${rail ? 'icon-rail:hidden' : ''}`}>{t(`navGroup.${group.key}`)}</div>
          {rail && index > 0 && <div aria-hidden="true" className="mx-2.5 my-2 hidden h-px bg-line icon-rail:block" />}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => <li key={item.to}><NavItemLink item={item} variant={variant} onNavigate={onNavigate} /></li>)}
          </ul>
        </div>
      ))}
    </nav>
  );
}
