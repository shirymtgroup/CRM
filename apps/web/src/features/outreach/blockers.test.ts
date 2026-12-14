import { describe, expect, it } from 'vitest';
import { en } from '@/shared/i18n/strings/en.ts';
import { he } from '@/shared/i18n/strings/he.ts';
import { translate, type StringKey, type Translate } from '@/shared/i18n/index.ts';
import { OutreachRefusal } from './api.ts';
import { BLOCKER_CODES, blockerText, draftChecks, firstBlocker, isBlockerCode, isIsrael, refusalText, uncheckedBlockers } from './blockers.ts';

const t: Translate = (key, values) => translate('en', key, values);

describe('blocker words', () => {
  it('has a plain text in both languages for every code the database names', () => {
    // The codes of supabase/migrations/20261209000011_outreach_gates.sql.
    expect([...BLOCKER_CODES].sort()).toEqual([
      'approach_sent', 'approach_waiting', 'contact_not_confirmed', 'country_not_cleared', 'in_queue', 'lead_not_open', 'limit', 'missing_mark',
      'missing_opt_out', 'no_contact', 'no_country', 'no_email', 'no_first_approach', 'no_linkedin', 'no_phone', 'no_whatsapp_consent', 'not_due',
      'opted_out', 'other_company', 'phone_format', 'replied', 'role_unchecked', 'suppressed',
    ]);
    for (const code of BLOCKER_CODES) {
      const key = `blocker.${code}` as StringKey;
      expect(en[key], code).toMatch(/\.$/);
      expect(he[key], code).not.toBe('');
      expect(blockerText(t, code)).toBe(en[key]);
    }
  });

  it('says what to do', () => {
    expect(blockerText(t, 'role_unchecked')).toBe("The person's role was not checked. Check it on the company page.");
    expect(blockerText(t, 'country_not_cleared')).toContain('Settings › Outreach');
    expect(blockerText(t, 'something_new')).toBe('something_new');
    expect(isBlockerCode('limit')).toBe(true);
    expect(isBlockerCode('limits')).toBe(false);
  });

  it('gives the first blocker for a disabled button, none when nothing blocks', () => {
    expect(firstBlocker(t, ['no_email', 'role_unchecked'])).toBe(en['blocker.no_email']);
    expect(firstBlocker(t, [])).toBeNull();
  });

  it('puts every blocker of a refusal into words, else the message', () => {
    expect(refusalText(t, new OutreachRefusal('x', ['opted_out', 'suppressed']))).toBe(`${en['blocker.opted_out']} ${en['blocker.suppressed']}`);
    expect(refusalText(t, new OutreachRefusal('The database said no', []))).toBe('The database said no');
    expect(refusalText(t, new Error('offline'))).toBe('offline');
    expect(refusalText(t, 'odd')).toBe('odd');
  });
});

describe('draft checks', () => {
  it('checks the message only before approval, and the mark only for Israel off LinkedIn', () => {
    const keys = (draft: Parameters<typeof draftChecks>[0]) => draftChecks(draft).map((check) => check.key);
    expect(keys({ status: 'pending', channel: 'email', recipient_country: 'Israel' })).toEqual(['contact', 'optedOut', 'suppressed', 'country', 'role', 'address', 'optOut', 'mark']);
    expect(keys({ status: 'pending', channel: 'linkedin', recipient_country: 'Israel' })).not.toContain('mark');
    expect(keys({ status: 'pending', channel: 'email', recipient_country: 'India' })).not.toContain('mark');
    expect(keys({ status: 'approved', channel: 'email', recipient_country: 'Israel' })).not.toContain('optOut');
    expect(isIsrael(' israel ')).toBe(true);
    expect(isIsrael(null)).toBe(false);
  });

  it('keeps blockers no check covers', () => {
    const checks = draftChecks({ status: 'pending', channel: 'email', recipient_country: 'India' });
    expect(uncheckedBlockers(checks, ['role_unchecked', 'lead_not_open'])).toEqual(['lead_not_open']);
  });
});
