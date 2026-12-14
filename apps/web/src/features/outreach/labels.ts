// The words for the outreach vocabulary: channels, draft kinds and statuses, do-not-contact kinds, views.

import { Mail, MessageCircle, Send, UserRound, type LucideIcon } from 'lucide-react';
import { DO_NOT_CONTACT_KINDS, DRAFT_CHANNELS, DRAFT_KINDS, DRAFT_STATUSES } from '@ymt/domain';
import type { StringKey, Translate } from '@/shared/i18n/index.ts';
import type { Tone } from '@/shared/ui/index.ts';

const known = <List extends readonly string[]>(list: List, value: string): value is List[number] => list.some((item) => item === value);

export function channelLabel(t: Translate, channel: string): string {
  return known(DRAFT_CHANNELS, channel) ? t(`channel.${channel}` satisfies StringKey) : channel;
}

export const CHANNEL_ICONS: Record<string, LucideIcon> = { email: Mail, linkedin: UserRound, whatsapp: MessageCircle };
export const channelIcon = (channel: string): LucideIcon => CHANNEL_ICONS[channel] ?? Send;

export function kindLabel(t: Translate, kind: string): string {
  return known(DRAFT_KINDS, kind) ? t(`outreach.kind.${kind}` satisfies StringKey) : kind;
}

/** First approach is blue, a follow-up amber (DESIGN 7.6). */
export const kindTone = (kind: string): Tone => (kind === 'approach_followup' ? 'signal' : 'info');

export function draftStatusLabel(t: Translate, status: string): string {
  return known(DRAFT_STATUSES, status) ? t(`outreach.status.${status}` satisfies StringKey) : status;
}

export function dncKindLabel(t: Translate, kind: string): string {
  return known(DO_NOT_CONTACT_KINDS, kind) ? t(`dnc.kind.${kind}` satisfies StringKey) : kind;
}

export function languageLabel(t: Translate, language: string): string {
  return language === 'he' ? t('contacts.language.he') : language === 'en' ? t('contacts.language.en') : language;
}

/** The views of the Outreach screen, in the address as ?view=. */
export const OUTREACH_VIEWS = ['approve', 'send', 'followups', 'sent', 'rejected'] as const;
export type OutreachView = (typeof OUTREACH_VIEWS)[number];

/** The view a draft of this status is shown in. */
export function viewOfStatus(status: string): OutreachView {
  return status === 'approved' ? 'send' : status === 'sent' ? 'sent' : status === 'rejected' ? 'rejected' : 'approve';
}

/** The view from the address; the old ?tab= values still work (approve, send, waiting, sent). */
export function viewFromParams(params: URLSearchParams): OutreachView {
  const asked = params.get('view') ?? params.get('tab');
  if (asked === 'waiting') return 'followups';
  return OUTREACH_VIEWS.find((view) => view === asked) ?? 'approve';
}
