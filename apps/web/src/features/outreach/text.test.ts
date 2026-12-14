import { describe, expect, it } from 'vitest';
import { STRINGS, translate, type Translate } from '@/shared/i18n/index.ts';
import { channelLabel, dncKindLabel, draftStatusLabel, kindLabel, kindTone, languageLabel, viewFromParams, viewOfStatus } from './labels.ts';
import {
  FOLLOWUP_PLACEHOLDERS, TemplateError, firstLine, linkedinHref, localInputToIso, mailtoHref, nowLocalInput, renderTemplate, unknownPlaceholders, whatsappHref,
} from './text.ts';

const t: Translate = (key, values) => translate('en', key, values);
const VALUES = Object.fromEntries(FOLLOWUP_PLACEHOLDERS.map((name) => [name, `<${name}>`])) as Record<(typeof FOLLOWUP_PLACEHOLDERS)[number], string>;

describe('follow-up templates', () => {
  it('fills every known placeholder, spaces allowed', () => {
    expect(renderTemplate('Hi {{contact_name}}, follow-up {{ followup_number }} of {{max_followups}} from {{our_company}}', VALUES))
      .toBe('Hi <contact_name>, follow-up <followup_number> of <max_followups> from <our_company>');
  });

  it('refuses an unknown placeholder instead of leaving a gap', () => {
    expect(() => renderTemplate('Hi {{first_name}}', VALUES)).toThrow(TemplateError);
    try {
      renderTemplate('{{first_name}}', VALUES);
    } catch (error) {
      expect((error as TemplateError).placeholder).toBe('first_name');
    }
    expect(unknownPlaceholders('{{contact_name}} {{first_name}} {{first_name}} {{x}}')).toEqual(['first_name', 'x']);
    expect(unknownPlaceholders('plain text')).toEqual([]);
  });
});

describe('send links', () => {
  it('opens the mail with subject and text', () => {
    expect(mailtoHref(' noa@a.com ', 'Hello there', 'Line 1\nLine 2')).toBe('mailto:noa@a.com?subject=Hello%20there&body=Line%201%0ALine%202');
    expect(mailtoHref('noa@a.com', null, 'x')).toBe('mailto:noa@a.com?body=x');
  });

  it('opens WhatsApp on the digits of an international number', () => {
    expect(whatsappHref('+972 50-123-4567', 'שלום')).toBe(`https://wa.me/972501234567?text=${encodeURIComponent('שלום')}`);
    expect(whatsappHref('00972501234567', 'x')).toBe('https://wa.me/972501234567?text=x');
  });

  it('opens a LinkedIn profile only when it is a web address', () => {
    expect(linkedinHref(' https://www.linkedin.com/in/noa ')).toBe('https://www.linkedin.com/in/noa');
    expect(linkedinHref('linkedin.com/in/noa')).toBeNull();
  });
});

describe('small text helpers', () => {
  it('summarises a message by its first real line', () => {
    expect(firstLine('פרסומת\n\n  Dear Noa,\nMore')).toBe('Dear Noa,');
    expect(firstLine('')).toBe('');
  });

  it('reads a local date and time', () => {
    expect(localInputToIso('')).toBeNull();
    expect(localInputToIso('not a time')).toBeNull();
    expect(localInputToIso('2026-12-09T10:30')).toBe(new Date('2026-12-09T10:30').toISOString());
    expect(nowLocalInput(new Date('2026-12-09T10:30:45'))).toBe('2026-12-09T10:30');
  });
});

describe('labels', () => {
  it('names channels, kinds, statuses, do-not-contact kinds and languages', () => {
    expect(channelLabel(t, 'whatsapp')).toBe(STRINGS.en['channel.whatsapp']);
    expect(channelLabel(t, 'fax')).toBe('fax');
    expect(kindLabel(t, 'approach_followup')).toBe('Follow-up');
    expect(kindTone('approach_followup')).toBe('signal');
    expect(kindTone('first_approach')).toBe('info');
    expect(draftStatusLabel(t, 'approved')).toBe('To send');
    expect(dncKindLabel(t, 'domain')).toBe('Domain');
    expect(languageLabel(t, 'he')).toBe(STRINGS.en['contacts.language.he']);
  });

  it('maps a status to its view, and the address to a view (old ?tab= too)', () => {
    expect(viewOfStatus('approved')).toBe('send');
    expect(viewOfStatus('pending')).toBe('approve');
    expect(viewOfStatus('rejected')).toBe('rejected');
    expect(viewFromParams(new URLSearchParams('view=sent'))).toBe('sent');
    expect(viewFromParams(new URLSearchParams('tab=waiting'))).toBe('followups');
    expect(viewFromParams(new URLSearchParams('tab=approve'))).toBe('approve');
    expect(viewFromParams(new URLSearchParams('view=nonsense'))).toBe('approve');
  });
});
