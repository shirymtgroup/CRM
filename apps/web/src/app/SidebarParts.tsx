// Pieces of the sidebar that the phone's top bar and "More" sheet reuse.

import { Keyboard, LogOut, Monitor, Moon, ChevronLeft, ChevronRight, Search, Sun, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Kbd, Tooltip, useTheme, type ThemePreference } from '@/shared/ui/index.ts';
import { NavItemLink } from './NavGroups.tsx';
import { SETTINGS_ITEM } from './navigation.ts';

const THEME_ICONS: Record<ThemePreference, LucideIcon> = { system: Monitor, light: Sun, dark: Moon };
const FOOTER_BUTTON = 'flex h-8 min-w-8 items-center justify-center rounded-control px-1.5 text-muted transition-colors transition-ui hover:bg-fg/5 hover:text-fg';

export function Brand({ rail }: { rail: boolean }) {
  const { t } = useI18n();
  return (
    <div className={`flex items-center gap-2.5 px-2 pb-3 pt-1 ${rail ? 'icon-rail:justify-center icon-rail:px-0' : ''}`}>
      <img src="/brand/ymt-mark.svg" alt="" className="brand-mark-light h-[14px] w-9 shrink-0" />
      <img src="/brand/ymt-mark-dark.svg" alt="" className="brand-mark-dark h-[14px] w-9 shrink-0" />
      <div className={rail ? 'icon-rail:hidden' : ''}>
        <div className="tight text-md font-bold leading-5 text-fg">YMT Group</div>
        <div className="text-2xs leading-[14px] text-subtle">{t('app.tagline')}</div>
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

/** Cycles system → light → dark. */
function ThemeSwitch() {
  const { t } = useI18n();
  const { preference, choose, preferences } = useTheme();
  const next = preferences[(preferences.indexOf(preference) + 1) % preferences.length] ?? 'system';
  const Icon = THEME_ICONS[preference];
  const label = t('theme.current', { theme: t(`theme.${preference}`) });
  return (
    <Tooltip label={label}>
      {(id) => (
        <button type="button" aria-describedby={id} aria-label={label} onClick={() => choose(next)} className={FOOTER_BUTTON}>
          <Icon aria-hidden="true" size={15} />
        </button>
      )}
    </Tooltip>
  );
}

/** Switches between Hebrew and English; it shows the language it switches to. */
export function LanguageButton() {
  const { language, setLanguage } = useI18n();
  const other = language === 'he' ? 'en' : 'he';
  return (
    <button type="button" lang={other} onClick={() => setLanguage(other)} className={`${FOOTER_BUTTON} text-xs font-semibold`}>
      {language === 'he' ? 'EN' : 'עב'}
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

/** Settings, the signed-in person, and the small switches: theme, language, shortcuts, sign out. */
export function SidebarFooter({ variant, account, onShortcuts, onNavigate }: { variant: 'rail' | 'full'; account: Account; onShortcuts?: () => void; onNavigate?: () => void }) {
  const { t } = useI18n();
  const { person, onSignOut } = account;
  const rail = variant === 'rail';
  const shortcuts = onShortcuts && (
    <Tooltip label={t('shortcuts.title')} kbd="?">
      {(id) => (
        <button type="button" onClick={onShortcuts} aria-describedby={id} aria-label={t('shortcuts.title')} className={`${FOOTER_BUTTON} max-md:hidden`}>
          <Keyboard aria-hidden="true" size={15} />
        </button>
      )}
    </Tooltip>
  );
  return (
    <div className="mt-auto flex flex-col gap-1.5 pt-2">
      <div className={`flex items-center gap-0.5 ${rail ? 'icon-rail:flex-col' : ''}`}>
        <div className={`min-w-0 flex-1 ${rail ? 'icon-rail:w-full icon-rail:flex-none' : ''}`}><NavItemLink item={SETTINGS_ITEM} variant={variant} onNavigate={onNavigate} /></div>
        <ThemeSwitch />
        <LanguageButton />
        {shortcuts}
      </div>
      <div className={`flex items-center gap-2 border-t border-line pt-2 ps-1 ${rail ? 'icon-rail:flex-col icon-rail:ps-0' : ''}`}>
        {person && (
          <>
            <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-2xs font-bold text-primary">{initials(person)}</span>
            <bdi className={`min-w-0 flex-1 truncate text-sm font-medium text-fg ${rail ? 'icon-rail:sr-only' : ''}`}>{person}</bdi>
          </>
        )}
        <span className={person ? '' : 'ms-auto'}>
          <Tooltip label={t('auth.logout')}>
            {(id) => (
              <button type="button" onClick={onSignOut} aria-describedby={id} aria-label={t('auth.logout')} className={FOOTER_BUTTON}>
                <LogOut aria-hidden="true" size={15} className="rtl:-scale-x-100" />
              </button>
            )}
          </Tooltip>
        </span>
      </div>
    </div>
  );
}
