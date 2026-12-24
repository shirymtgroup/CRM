import { describe, expect, it } from 'vitest';
import { personAt, reviewLead } from '@/test/reviewLeads.ts';
import { weeklyCard } from './weekly.ts';

const withCompany = (changes: object) => {
  const lead = reviewLead();
  return { ...lead, company: { ...lead.company, ...changes } };
};

describe('the card of the weekly review (R-VIEW-08)', () => {
  it('shows the written brief', () => {
    const card = weeklyCard(withCompany({ brief: {
      about: 'טפטפות', why: 'פתחה משרד', question: 'מי המפיץ', abroad: 'yes', abroad_note: 'ספרד', abroad_url: 'https://a.example', worth: '5 מיליון', worth_note: 'שווי',
      home: 'check', home_note: 'מטה בארה"ב',
    } }));
    expect(card).toMatchObject({
      about: 'טפטפות', why: 'פתחה משרד', question: 'מי המפיץ', abroad: { answer: 'yes', note: 'ספרד', url: 'https://a.example' },
      worth: { text: '5 מיליון', note: 'שווי', url: null }, home: { answer: 'check', note: 'מטה בארה"ב', basis: null },
    });
  });

  it('falls back to what the search stored', () => {
    expect(weeklyCard(reviewLead())).toMatchObject({
      about: 'Makes drip irrigation systems.', why: 'Opened a Mumbai office.', question: 'revenue', abroad: { answer: 'yes', note: 'Spain' },
      worth: { text: null }, home: { answer: 'yes', basis: 'hq' }, contact: { name: 'Noa Levi', title: 'VP Sales' },
    });
  });

  it('says nothing it does not know', () => {
    const lead = { ...withCompany({ description: null, export_proof: 'unknown', customer_markets: [], israel_connection: null, contacts: [] }), reason_to_act: null, unknowns: [] };
    expect(weeklyCard(lead)).toMatchObject({
      about: 'Water', why: lead.business_need, question: null, abroad: { answer: null, note: null }, home: { answer: null, basis: null }, contact: null,
    });
    expect(weeklyCard(withCompany({ israel_connection: 'israeli_unit' })).home).toMatchObject({ answer: 'check', basis: 'unit' });
  });

  it('prefers a confirmed person and leaves out a dismissed one', () => {
    const contacts = [personAt({ id: 1, status: 'dismissed', full_name: 'A' }), personAt({ id: 2, full_name: 'B' }), personAt({ id: 3, status: 'confirmed', full_name: 'C' })];
    expect(weeklyCard(withCompany({ contacts })).contact?.name).toBe('C');
    expect(weeklyCard(withCompany({ contacts: contacts.slice(0, 1) })).contact).toBeNull();
  });
});
