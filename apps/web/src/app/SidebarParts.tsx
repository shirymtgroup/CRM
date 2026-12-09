// Pieces of the sidebar that the phone's top bar and "More" sheet reuse.

import { Keyboard, LogOut, Monitor, Moon, Search, Sun, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/features/auth/index.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { Tooltip, useTheme, type ThemePreference } from '@/shared/ui/index.ts';

const THEME_ICONS: Record<ThemePreference, LucideIcon> = { system: Monitor, light: Sun, dark: Moon };
const FOOTER_BUTTON = 'flex min-h-10 items-center rounded-[6px] px-2 text-sidebar-muted hover:bg-sidebar-active hover:text-sidebar-fg';

export function Brand({ compact }: { compact: boolean }) {
  const { t } = useI18n();
  return (
    <div className={`mb-6 flex items-center gap-2 ${compact ? 'justify-center' : 'px-2'}`}>
      <img src="/icon.svg" alt="" className="h-8 w-8 rounded-md" />
      {!compact && (
        <div>
          <div className="text-base font-bold leading-tight text-sidebar-fg">YMT Group</div>
          <div className="text-[11px] text-sidebar-muted">{t('app.tagline')}</div>
        </div>
      )}
    </div>
  );
}

export function SearchButton({ compact, onSearch }: { compact: boolean; onSearch: () => void }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onSearch} className="mb-4 flex min-h-10 w-full items-center gap-2 rounded-[6px] bg-sidebar-active px-3 text-sm text-sidebar-muted hover:text-sidebar-fg" aria-label={t('palette.title')}>
      <Search aria-hidden="true" size={16} />
      {!compact && <><span className="flex-1 text-start">{t('palette.short')}</span><kbd dir="ltr" className="rounded border border-white/20 px-1 text-[11px]">Ctrl K</kbd></>}
    </button>
  );
}

/** Cycles system → light → dark. */
function ThemeSwitch({ compact }: { compact: boolean }) {
  const { t } = useI18n();
  const { preference, choose, preferences } = useTheme();
  const next = preferences[(preferences.indexOf(preference) + 1) % preferences.length] ?? 'system';
  const Icon = THEME_ICONS[preference];
  const label = t('theme.current', { theme: t(`theme.${preference}`) });
  return (
    <Tooltip label={compact ? label : undefined}>
      {(id) => (
        <button type="button" aria-describedby={id} aria-label={label} onClick={() => choose(next)} className={`${FOOTER_BUTTON} gap-2 text-xs`}>
          <Icon aria-hidden="true" size={16} />{!compact && t(`theme.${preference}`)}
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
    <button type="button" lang={other} onClick={() => setLanguage(other)} className="min-h-10 rounded-[6px] px-2 text-xs font-semibold text-sidebar-muted hover:bg-sidebar-active hover:text-sidebar-fg">
      {language === 'he' ? 'EN' : 'עב'}
    </button>
  );
}

export function SidebarFooter({ compact, onShortcuts }: { compact: boolean; onShortcuts?: () => void }) {
  const { t } = useI18n();
  const { profile, signOut } = useAuth();
  return (
    <div className="mt-auto flex flex-col gap-2 border-t border-white/10 pt-4">
      <div className={`flex ${compact ? 'flex-col items-center' : 'items-center justify-between'} gap-1`}>
        <ThemeSwitch compact={compact} />
        <LanguageButton />
        {onShortcuts && (
          <Tooltip label={t('shortcuts.title')}>
            {(id) => (
              <button type="button" onClick={onShortcuts} aria-describedby={id} aria-label={t('shortcuts.title')} className={FOOTER_BUTTON}>
                <Keyboard aria-hidden="true" size={16} />
              </button>
            )}
          </Tooltip>
        )}
        <Tooltip label={t('auth.logout')}>
          {(id) => (
            <button type="button" onClick={() => { void signOut(); }} aria-describedby={id} aria-label={t('auth.logout')} className={FOOTER_BUTTON}>
              <LogOut aria-hidden="true" size={16} className="rtl:-scale-x-100" />
            </button>
          )}
        </Tooltip>
      </div>
      {!compact && profile && <div className="truncate px-1 text-xs text-sidebar-muted"><bdi>{profile.display_name}</bdi></div>}
    </div>
  );
}
