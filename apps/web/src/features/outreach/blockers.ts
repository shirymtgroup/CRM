// The blocker codes of the outreach gates, in words a person can act on. The database is the real rule; it names
// the same codes in a refusal (DETAIL of error 23514) and in the queue's `blockers`, so the screen can say what stops
// a draft before anyone clicks.

import type { StringKey, Translate } from '@/shared/i18n/index.ts';
import { OutreachRefusal } from './api.ts';

export const BLOCKER_CODES = [
  'no_contact', 'contact_not_confirmed', 'opted_out', 'suppressed', 'no_country', 'country_not_cleared', 'role_unchecked', 'no_email',
  'no_linkedin', 'no_phone', 'phone_format', 'no_whatsapp_consent', 'missing_opt_out', 'missing_mark', 'lead_not_open', 'other_company',
  'approach_sent', 'approach_waiting', 'no_first_approach', 'replied', 'in_queue', 'limit', 'not_due',
] as const;
export type BlockerCode = (typeof BLOCKER_CODES)[number];

export function isBlockerCode(code: string): code is BlockerCode {
  return BLOCKER_CODES.some((known) => known === code);
}

/** What a blocker means and what to do about it. An unknown code is shown as it is. */
export function blockerText(t: Translate, code: string): string {
  return isBlockerCode(code) ? t(`blocker.${code}` satisfies StringKey) : code;
}

/** The first blocker in words, for a disabled button's reason; null when nothing blocks. */
export function firstBlocker(t: Translate, blockers: readonly string[]): string | null {
  const first = blockers[0];
  return first === undefined ? null : blockerText(t, first);
}

/** A failed outreach change in words: every blocker of a refusal, else the database's own message. */
export function refusalText(t: Translate, error: unknown): string {
  if (error instanceof OutreachRefusal && error.blockers.length > 0) return error.blockers.map((code) => blockerText(t, code)).join(' ');
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * The checks of a draft before approval (DESIGN 7.6), each passed unless one of its codes blocks. The advertisement
 * mark is checked only for a recipient in Israel on e-mail or WhatsApp; the message checks only before approval.
 */
export interface DraftCheck {
  key: string;
  label: StringKey;
  codes: readonly BlockerCode[];
}

const RECIPIENT_CHECKS: readonly DraftCheck[] = [
  { key: 'contact', label: 'outreach.check.contact', codes: ['no_contact', 'contact_not_confirmed'] },
  { key: 'optedOut', label: 'outreach.check.optedOut', codes: ['opted_out'] },
  { key: 'suppressed', label: 'outreach.check.suppressed', codes: ['suppressed'] },
  { key: 'country', label: 'outreach.check.country', codes: ['no_country', 'country_not_cleared'] },
  { key: 'role', label: 'outreach.check.role', codes: ['role_unchecked'] },
  { key: 'address', label: 'outreach.check.address', codes: ['no_email', 'no_linkedin', 'no_phone', 'phone_format', 'no_whatsapp_consent'] },
];
const OPT_OUT_CHECK: DraftCheck = { key: 'optOut', label: 'outreach.check.optOut', codes: ['missing_opt_out'] };
const MARK_CHECK: DraftCheck = { key: 'mark', label: 'outreach.check.mark', codes: ['missing_mark'] };

export const isIsrael = (country: string | null | undefined): boolean => (country ?? '').trim().toLowerCase() === 'israel';

export function draftChecks(draft: { status: string; channel: string; recipient_country: string | null }): readonly DraftCheck[] {
  if (draft.status !== 'pending') return RECIPIENT_CHECKS;
  const marked = isIsrael(draft.recipient_country) && draft.channel !== 'linkedin';
  return [...RECIPIENT_CHECKS, OPT_OUT_CHECK, ...(marked ? [MARK_CHECK] : [])];
}

/** The blockers no check covers, so none is ever hidden. */
export function uncheckedBlockers(checks: readonly DraftCheck[], blockers: readonly string[]): string[] {
  const covered = new Set<string>(checks.flatMap((check) => check.codes));
  return blockers.filter((code) => !covered.has(code));
}
