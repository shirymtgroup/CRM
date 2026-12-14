// The frame of Settings: the section list at the start (a select on a phone) and the open section beside it, at most
// 720px wide. Each section is a child route of /settings; /settings itself opens the first section.

import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useI18n } from '@/shared/i18n/index.ts';
import { Select } from '@/shared/ui/index.ts';
import { SETTINGS_SECTIONS, settingsPath } from '../sections.ts';

export function SettingsLayout() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = SETTINGS_SECTIONS.find((section) => pathname.startsWith(settingsPath(section)));
  return (
    <div className="grid gap-5 md:grid-cols-[200px_minmax(0,720px)]">
      <nav aria-label={t('settings.sections')}>
        <Select aria-label={t('settings.sections')} className="md:hidden" value={current?.key ?? ''}
          onChange={(event) => {
            const next = SETTINGS_SECTIONS.find((section) => section.key === event.target.value);
            if (next) void navigate(settingsPath(next));
          }}>
          {SETTINGS_SECTIONS.map((section) => <option key={section.key} value={section.key}>{t(section.label)}</option>)}
        </Select>
        <ul className="flex flex-col gap-0.5 max-md:hidden">
          {SETTINGS_SECTIONS.map((section) => {
            const Icon = section.icon;
            return (
              <li key={section.key}>
                <NavLink to={settingsPath(section)}
                  className={({ isActive }) => `flex h-8 items-center gap-2 rounded-control px-2.5 text-sm transition-colors transition-ui ${isActive ? 'bg-selected font-semibold text-fg' : 'text-muted hover:bg-hover hover:text-fg'}`}>
                  <Icon aria-hidden="true" size={16} />{t(section.label)}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}

/** /settings: the first section. */
export function SettingsIndex() {
  const first = SETTINGS_SECTIONS[0];
  return <Navigate to={first ? settingsPath(first) : '/today'} replace />;
}
