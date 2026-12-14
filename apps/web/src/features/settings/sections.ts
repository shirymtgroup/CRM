// The sections of Settings (/settings/:section), in the order of the section list (design/DESIGN.md 7.14).
// This is the single list: a feature that adds a settings page adds its entry here and its child route under
// /settings in app/App.tsx. Sections of the design not built yet (general, people, audit …) are not listed.

import { Bot, Send, type LucideIcon } from 'lucide-react';
import type { StringKey } from '@/shared/i18n/index.ts';

export interface SettingsSection {
  /** The last part of the address: /settings/<key>. */
  key: string;
  label: StringKey;
  icon: LucideIcon;
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { key: 'outreach', label: 'settings.section.outreach', icon: Send },
  { key: 'agent', label: 'settings.section.agent', icon: Bot },
];

export const settingsPath = (section: SettingsSection): string => `/settings/${section.key}`;
