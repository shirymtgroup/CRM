// Settings › General (/settings/general): the language and the theme, for this person on this device.

import { Languages, Monitor, Moon, Sun } from 'lucide-react';
import { LANGUAGES, type Language } from '@ymt/domain';
import { useI18n } from '@/shared/i18n/index.ts';
import { Card, PageHeader, SegmentedControl, THEME_PREFERENCES, useTheme, type ThemePreference } from '@/shared/ui/index.ts';

const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon } as const;
const LANGUAGE_NAMES: Record<Language, string> = { he: 'עברית', en: 'English' };

export function GeneralSettingsPage() {
  const { t, language, setLanguage } = useI18n();
  const theme = useTheme();
  return (
    <>
      <PageHeader title={t('settings.general.title')} breadcrumb={[{ label: t('nav.settings'), to: '/settings' }]} subtitle={t('settings.general.subtitle')} />
      <Card>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col items-start gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-fg"><Languages aria-hidden="true" size={16} />{t('settings.general.language')}</h2>
            <SegmentedControl<Language> label={t('settings.general.language')} value={language} onChange={setLanguage}
              options={LANGUAGES.map((key) => ({ key, label: <span lang={key}>{LANGUAGE_NAMES[key]}</span> }))} />
          </div>
          <div className="flex flex-col items-start gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-fg"><Sun aria-hidden="true" size={16} />{t('settings.general.theme')}</h2>
            <SegmentedControl<ThemePreference> label={t('settings.general.theme')} value={theme.preference} onChange={theme.choose}
              options={THEME_PREFERENCES.map((key) => ({ key, label: t(`theme.${key}`), icon: THEME_ICONS[key] }))} />
            <p className="text-xs text-subtle">{t('settings.general.themeHint')}</p>
          </div>
        </div>
      </Card>
    </>
  );
}
