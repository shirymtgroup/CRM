import { NavLink } from 'react-router-dom';
import { useI18n } from '@/shared/i18n/index.ts';
import { CountBadge, Tooltip } from '@/shared/ui/index.ts';
import { NAV_GROUPS, type NavItem } from './navigation.ts';
import { useNavCounts } from './useNavCounts.ts';

interface NavProps {
  /** Icon rail: icons only, names in tooltips. */
  compact: boolean;
  onNavigate?: () => void;
}

function navClass({ isActive }: { isActive: boolean }): string {
  return `group relative flex min-h-11 items-center gap-3 rounded-[6px] px-3 text-sm transition-colors transition-ui ${
    isActive ? 'bg-sidebar-active font-semibold text-sidebar-fg' : 'text-sidebar-muted hover:bg-sidebar-active hover:text-sidebar-fg'
  }`;
}

function NavItemLink({ item, compact, onNavigate }: NavProps & { item: NavItem }) {
  const { t } = useI18n();
  const counts = useNavCounts();
  const count = item.count ? counts[item.count] : 0;
  const Icon = item.icon;
  const label = t(item.key);
  const link = (tooltipId: string | undefined) => (
    <NavLink to={item.to} end={item.end} className={navClass} onClick={onNavigate} aria-describedby={tooltipId} aria-label={compact ? label : undefined}>
      {({ isActive }) => (
        <>
          {isActive && <span aria-hidden="true" className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-signal" />}
          <Icon aria-hidden="true" size={19} className="shrink-0" />
          {!compact && <span className="flex-1 truncate">{label}</span>}
          {count > 0 && (
            <span className={compact ? 'absolute -top-0.5 end-0.5' : ''}>
              <CountBadge count={count} label={t('nav.countLabel', { count })} />
            </span>
          )}
        </>
      )}
    </NavLink>
  );
  return compact ? <Tooltip label={label} className="w-full">{link}</Tooltip> : link(undefined);
}

export function NavGroups({ compact, onNavigate }: NavProps) {
  const { t } = useI18n();
  return (
    <nav aria-label={t('nav.main')} className="flex flex-col gap-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.key}>
          {!compact && <div className="mb-1 px-3 text-xs font-semibold tracking-wide text-sidebar-muted/80">{t(`navGroup.${group.key}`)}</div>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => <li key={item.to}><NavItemLink item={item} compact={compact} onNavigate={onNavigate} /></li>)}
          </ul>
        </div>
      ))}
    </nav>
  );
}
