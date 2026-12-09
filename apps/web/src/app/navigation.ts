// Single navigation map shared by the sidebar, the mobile tab bar, the command palette, the shortcuts and the routes.

import {
  Ban, Building2, CalendarDays, ChartColumn, ChartPie, ClipboardList, ListChecks, MessagesSquare, Route as RouteIcon, ScanSearch,
  Settings, Sun, Target, type LucideIcon,
} from 'lucide-react';
import type { StringKey } from '@/shared/i18n/index.ts';
import type { NavCounts } from './useNavCounts.ts';

export interface NavItem {
  to: string;
  key: StringKey;
  icon: LucideIcon;
  /** Active only on the exact address, not on the screens below it. */
  end?: boolean;
  /** Two-key sequence, e.g. "g t". */
  hotkey?: string;
  count?: keyof NavCounts;
  /** Shown in the phone's bottom tab bar. */
  mobile?: boolean;
}

export interface NavGroup {
  key: 'today' | 'research' | 'clients' | 'manage';
  items: readonly NavItem[];
}

export const HOME_PATH = '/today';

export const NAV_GROUPS: readonly NavGroup[] = [
  { key: 'today', items: [
    { to: '/today', key: 'nav.today', icon: Sun, hotkey: 'g t', mobile: true },
    { to: '/drafts', key: 'nav.drafts', icon: ListChecks, hotkey: 'g a', count: 'drafts', mobile: true },
    { to: '/calendar', key: 'nav.calendar', icon: CalendarDays, hotkey: 'g m' },
  ] },
  { key: 'research', items: [
    { to: '/flow', key: 'nav.flow', icon: RouteIcon, hotkey: 'g f', count: 'flow', mobile: true },
    { to: '/research', key: 'nav.research', icon: ScanSearch, end: true, hotkey: 'g r', count: 'review', mobile: true },
    { to: '/conversations', key: 'nav.conversations', icon: MessagesSquare, hotkey: 'g v', count: 'conversations' },
    { to: '/research/templates', key: 'nav.searchTemplates', icon: Target, hotkey: 'g e' },
    { to: '/research/watch-lists', key: 'nav.watchLists', icon: ClipboardList },
    { to: '/research/excluded', key: 'nav.excludedCompanies', icon: Ban },
    { to: '/reports/outreach', key: 'nav.outreachReport', icon: ChartPie },
    { to: '/research/metrics', key: 'nav.researchMetrics', icon: ChartColumn },
  ] },
  { key: 'clients', items: [
    { to: '/clients', key: 'nav.clients', icon: Building2, hotkey: 'g c', mobile: true },
  ] },
  { key: 'manage', items: [
    { to: '/settings', key: 'nav.settings', icon: Settings, hotkey: 'g s' },
  ] },
];

export const NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

/** Addresses of the old app whose screens were renamed (docs/REWRITE_PLAN.md section 5). */
export const RENAMED_PATHS: Readonly<Record<string, string>> = {
  '/approvals': '/drafts',
  '/research/mandates': '/research/templates',
  '/research/blocked': '/research/excluded',
};
