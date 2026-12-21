// Pieces of the sidebar that the phone's top bar and "More" sheet reuse.

import { ChevronLeft, ChevronRight, ChevronsUpDown, Keyboard, Languages, LogOut, Moon, Search, Sun, UserRound } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Kbd, Menu, Tooltip, useTheme } from '@/shared/ui/index.ts';
import { NavItemLink } from './NavGroups.tsx';
import { SETTINGS_ITEM } from './navigation.ts';


export function Brand({ rail }: { rail: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 px-2 pb-3 pt-1 ${rail ? 'icon-rail:justify-center icon-rail:px-0' : ''}`}>
      <img src="/brand/ymt-mark.svg" alt="" className="brand-mark-light h-[14px] w-9 shrink-0" />
      <img src="/brand/ymt-mark-dark.svg" alt="" className="brand-mark-dark h-[14px] w-9 shrink-0" />
      <div className={rail ? 'icon-rail:hidden' : ''}>
        <div className="tight text-md font-bold leading-5 text-fg">YMT Group</div>
      </div>
    </div>
  );
}

/** Collapses the wide sidebar to its icon rail and back. */
export interface SidebarToggle {
  collapsed: boolean;
  onToggle: () => void;
}

/** A small round button on the sidebar's inner edge. Only on a wide screen: narrower, the sidebar is always the rail. */
export function CollapseButton({ collapsed, onToggle }: SidebarToggle) {
  const { t } = useI18n();
  const label = t(collapsed ? 'sidebar.expand' : 'sidebar.collapse');
  const Icon = collapsed ? ChevronRight : ChevronLeft;
  return (
    <span className="absolute -end-3 top-4 z-40 hidden wide:block">
      <Tooltip label={label} kbd="[" side="end">
        {(id) => (
          <button type="button" onClick={onToggle} aria-describedby={id} aria-label={label} aria-expanded={!collapsed} className="flex h-6 w-6 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-e1 transition-colors transition-ui hover:border-line-strong hover:text-fg">
            <Icon aria-hidden="true" size={14} className="rtl:-scale-x-100" />
          </button>
        )}
      </Tooltip>
    </span>
  );
}

export function SearchButton({ onSearch }: { onSearch: () => void }) {
  const { t } = useI18n();
  return (
    // Named by its visible text ("Search Ctrl K"); on the narrow rail the word stays for screen readers.
    <button type="button" onClick={onSearch} className="mb-2 flex h-8 w-full items-center gap-2 rounded-control border border-line bg-surface px-2 text-sm text-subtle shadow-e1 transition-colors transition-ui hover:border-line-strong hover:text-muted icon-rail:justify-center icon-rail:px-0">
      <Search aria-hidden="true" size={15} className="shrink-0" />
      <span className="flex-1 text-start icon-rail:sr-only">{t('palette.short')}</span>
      <Kbd keys="Ctrl K" className="icon-rail:hidden" />
    </button>
  );
}

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0] ?? '').join('').toUpperCase();
}

/** The signed-in person. */
export interface Account {
  /** Their profile id; null in Storybook. */
  id: string | null;
  /** The signed-in person's name. */
  person: string | null;
  onSignOut: () => void;
}

/** Settings, and the signed-in person with the menu of what is theirs: language, theme, shortcuts, sign out. */
export function SidebarFooter({ variant, account, onShortcuts, onNavigate }: { variant: 'rail' | 'full'; account: Account; onShortcuts?: () => void; onNavigate?: () => void }) {
  const { t, language, setLanguage } = useI18n();
  const { resolved, choose } = useTheme();
  const { person, onSignOut } = account;
  const rail = variant === 'rail';
  const dark = resolved === 'dark';
  return (
    <div className="mt-auto flex flex-col gap-1 pt-2">
      <NavItemLink item={SETTINGS_ITEM} variant={variant} onNavigate={onNavigate} />
      <Menu
        label={t('account.menu')}
        above
        className="w-full border-t border-line pt-2"
        trigger={(props) => (
          <button type="button" {...props}
            className={`flex min-h-9 w-full items-center gap-2 rounded-control px-1.5 text-start transition-colors transition-ui hover:bg-fg/5 ${rail ? 'icon-rail:justify-center icon-rail:px-0' : ''}`}>
            <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-2xs font-bold text-primary">{person ? initials(person) : <UserRound size={13} />}</span>
            <span className="sr-only">{person ? t('account.menuOf', { name: person }) : t('account.menu')}</span>
            <bdi aria-hidden="true" className={`min-w-0 flex-1 truncate text-sm font-medium text-fg ${rail ? 'icon-rail:hidden' : ''}`}>{person}</bdi>
            <ChevronsUpDown aria-hidden="true" size={14} className={`shrink-0 text-subtle ${rail ? 'icon-rail:hidden' : ''}`} />
          </button>
        )}
        items={[
          // Named in the language it switches to, so a person who cannot read the current one finds it.
          { key: 'language', label: language === 'he' ? 'English' : 'עברית', icon: Languages, onSelect: () => setLanguage(language === 'he' ? 'en' : 'he') },
          { key: 'theme', label: t(dark ? 'theme.switchLight' : 'theme.switchDark'), icon: dark ? Sun : Moon, onSelect: () => choose(dark ? 'light' : 'dark') },
          ...(onShortcuts ? [{ key: 'shortcuts', label: t('shortcuts.title'), icon: Keyboard, onSelect: onShortcuts }] : []),
          { key: 'signOut', label: t('auth.logout'), icon: LogOut, onSelect: onSignOut },
        ]}
      />
    </div>
  );
}
