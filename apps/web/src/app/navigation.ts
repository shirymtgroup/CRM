// Single navigation map shared by the sidebar, the phone's tab bar, the command palette, the shortcuts and the routes.
// Eleven destinations in two groups, and Settings in the sidebar's footer (design/DESIGN.md section 3).

import {
  Building2, CalendarDays, ChartColumn, ListFilter, ListTodo, Presentation, Route as RouteIcon, ScanSearch, Send, Settings, Sun, Target, type LucideIcon,
} from 'lucide-react';
import type { StringKey } from '@/shared/i18n/index.ts';
import type { NavCounts } from './useNavCounts.ts';

export interface NavItem {
  to: string;
  key: StringKey;
  icon: LucideIcon;
  /** Two-key sequence, e.g. "g t". */
  hotkey: string;
  /** The amber number beside the item: how many things wait for the signed-in person there. */
  count?: keyof NavCounts;
  /** Shown in the phone's bottom tab bar. */
  mobile?: boolean;
}

export interface NavGroup {
  key: 'work' | 'research';
  items: readonly NavItem[];
}

export const HOME_PATH = '/today';

export const NAV_GROUPS: readonly NavGroup[] = [
  { key: 'work', items: [
    { to: '/today', key: 'nav.today', icon: Sun, hotkey: 'g t', mobile: true },
    { to: '/review', key: 'nav.review', icon: ScanSearch, hotkey: 'g r', count: 'review', mobile: true },
    { to: '/flow', key: 'nav.flow', icon: RouteIcon, hotkey: 'g f', count: 'flow', mobile: true },
    { to: '/outreach', key: 'nav.outreach', icon: Send, hotkey: 'g o', count: 'outreach', mobile: true },
    { to: '/meetings', key: 'nav.meetings', icon: CalendarDays, hotkey: 'g m', count: 'meetings' },
    { to: '/calls', key: 'nav.calls', icon: Presentation, hotkey: 'g d' },
    { to: '/tasks', key: 'nav.tasks', icon: ListTodo, hotkey: 'g k', count: 'tasks' },
    { to: '/companies', key: 'nav.companies', icon: Building2, hotkey: 'g c' },
  ] },
  { key: 'research', items: [
    { to: '/search', key: 'nav.searchTemplates', icon: Target, hotkey: 'g s' },
    { to: '/lists', key: 'nav.lists', icon: ListFilter, hotkey: 'g l' },
    { to: '/reports', key: 'nav.reports', icon: ChartColumn, hotkey: 'g p' },
  ] },
];

/** Lives in the sidebar's footer, outside the groups. */
export const SETTINGS_ITEM: NavItem = { to: '/settings', key: 'nav.settings', icon: Settings, hotkey: 'g ,' };

/** Every destination, in the order of the sidebar. */
export const NAV_ITEMS: readonly NavItem[] = [...NAV_GROUPS.flatMap((group) => group.items), SETTINGS_ITEM];

/** Pages below a destination. The destination stays marked in the navigation while one of them is open. */
export const DETAIL_ROUTES: readonly { path: string; parent: NavItem['to'] }[] = [
  { path: '/review/list', parent: '/review' },
  { path: '/leads/:id', parent: '/flow' },
  { path: '/companies/:id', parent: '/companies' },
  { path: '/calls/:id', parent: '/calls' },
  { path: '/search/:id', parent: '/search' },
  { path: '/lists/watch/:id', parent: '/lists' },
  { path: '/settings/:section', parent: '/settings' },
];

/**
 * Addresses of the old app and of the first rewrite, and where each one leads now, so old bookmarks and links in
 * old e-mails keep working. A `:name` in the old address is carried into the new one.
 */
export const RENAMED_PATHS: Readonly<Record<string, string>> = {
  '/approvals': '/outreach?view=approve',
  '/drafts': '/outreach?view=approve',
  '/conversations': '/outreach?view=followups',
  '/conversations/:contactId': '/outreach?view=followups&person=:contactId',
  '/calendar': '/meetings',
  '/meetings/:id/complete': '/meetings?meeting=:id',
  '/research': '/review',
  '/research/cards/:id': '/leads/:id',
  '/research/mandates': '/search',
  '/research/mandates/:id': '/search/:id',
  '/research/templates': '/search',
  '/research/templates/:id': '/search/:id',
  '/research/watch-lists': '/lists?tab=watch',
  '/research/watch-lists/:id': '/lists/watch/:id',
  '/research/blocked': '/lists?tab=excluded',
  '/research/excluded': '/lists?tab=excluded',
  '/research/metrics': '/reports?tab=research',
  '/reports/outreach': '/reports?tab=outreach',
  '/clients': '/companies',
  '/clients/new': '/companies?new=1',
  // A deal of the first rewrite is now part of its lead, whose id is not the deal's: the lead flow is the way back.
  '/deals': '/flow',
  '/deals/*': '/flow',
};

/** The new address for an old one: every `:name` is replaced by the value the router read from the old address. */
export function renamedTarget(target: string, params: Readonly<Record<string, string | undefined>>): string {
  return target.replace(/:([A-Za-z]+)/g, (_match, name: string) => encodeURIComponent(params[name] ?? ''));
}
