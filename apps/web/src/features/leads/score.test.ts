import { describe, expect, it } from 'vitest';
import type { Tables } from '@/shared/supabase/index.ts';
import type { LeadEvidence } from './api.ts';
import { leadScore, scoreInputFor, scoredPeople } from './score.ts';

const NOW = new Date('2026-12-10T09:00:00Z');

function contact(over: Partial<Tables<'contacts'>> = {}): Tables<'contacts'> {
  return {
    id: 1, company_id: 7, lead_id: null, full_name: 'Noa Levi', job_title: 'VP Sales', status: 'confirmed', email: 'noa@acme.example', phone: '03-1',
    linkedin_url: null, verified: false, verified_at: null, verified_by: null, verified_source: null, opted_out_at: null, source_id: null, source_quote: null,
    via_agent: false, created_at: '2026-11-01T09:00:00Z', department: 'sales', country: null, dismiss_reason: null, preferred_channel: null,
    preferred_language: 'en', whatsapp_consent: false, ...over,
  };
}

function lead(over: Partial<LeadEvidence> = {}, contacts: Tables<'contacts'>[] = []): LeadEvidence {
  return {
    id: 12, company_id: 7, status: 'needs_review', owner_id: 'u1', origin: 'research', target_country: 'India', need_type: 'sourcing',
    business_need: 'A distributor', reason_to_act: null, proposed_service: null, evidence_date: '2026-11-01', evidence_quote: 'We look for a partner.',
    evidence_check: 'confirmed', verdict: 'match', verdict_reason: null, trigger_kind: 'distributor_search', trigger_live: null, trigger_checked_at: null,
    subsector_fit: 'priority', service_code: 'IL-1', originator: null, defer_until: null, decision_reason: null, decision_note: null, decided_at: null,
    opened_at: null, via_agent: true, created_at: '2026-11-20T09:00:00Z', flags: [], unknowns: [], owner: null, decider: null, source: null,
    template: { id: 2, code: 'IN-AGRI', name: 'Agri' }, version: { id: 4, version: 1, service_codes: ['IL-1'] },
    company: {
      id: 7, name: 'Acme', industry: 'Agri', sector: null, subsector: null, country: 'Israel', website: 'https://www.acme.co.il', employees_min: null,
      employees_max: null, revenue_usd_min: null, revenue_usd_max: null, israel_connection: null, export_proof: null, markets: {}, excluded: [], contacts,
      description: null, customer_markets: [], brief: {},
      facts: [
        { id: 1, field: 'revenue', value: '$5M', quote: null, checked_at: '2026-11-20T09:00:00Z', source: { url: 'https://acme.co.il/about', published_on: null } },
        { id: 2, field: 'employees', value: '40', quote: null, checked_at: '2026-11-20T09:00:00Z', source: null },
      ],
    },
    ...over,
  };
}

const OFFERINGS = [
  { code: 'IL-1', line: 'IL', name_en: 'Entry', name_he: 'כניסה', status: 'ready' },
  { code: 'IL-2', line: 'IL', name_en: 'Other', name_he: 'אחר', status: 'not a status' },
];

describe('scoredPeople (rule R-SCO-06, same as peopleOfLead in tools/score-parity)', () => {
  it("counts the lead's own people (not dismissed) as verified when added, without their phone", () => {
    const people = scoredPeople(lead({}, [
      contact({ id: 2, lead_id: 12, status: 'suggested', email: null, linkedin_url: 'https://linkedin.com/in/x', phone: '050', created_at: '2026-11-25T09:00:00Z' }),
      contact({ id: 3, lead_id: 12, status: 'dismissed' }),
    ]));
    expect(people).toEqual([{ status: 'suggested', email: null, linkedin_url: 'https://linkedin.com/in/x', phone: null, verified_at: '2026-11-25T09:00:00Z' }]);
  });

  it('counts confirmed company contacts only when verified with a date and not opted out', () => {
    const people = scoredPeople(lead({}, [
      contact({ id: 4, verified: true, verified_at: '2026-12-01T09:00:00Z' }),
      contact({ id: 5, verified: true, verified_at: null }),
      contact({ id: 6, verified: false, verified_at: '2026-12-01T09:00:00Z' }),
      contact({ id: 7, verified: true, verified_at: '2026-12-01T09:00:00Z', opted_out_at: '2026-12-02T09:00:00Z' }),
    ]));
    expect(people).toEqual([{ status: 'confirmed', email: 'noa@acme.example', linkedin_url: null, phone: '03-1', verified_at: '2026-12-01T09:00:00Z' }]);
  });

  it('counts a contact linked to the lead twice when it is also a verified company contact, with its own verification time', () => {
    const confirmed = contact({ id: 8, lead_id: 12, status: 'confirmed', verified: true, verified_at: '2026-12-05T09:00:00Z', created_at: '2026-08-01T09:00:00Z' });
    expect(scoredPeople(lead({}, [confirmed]))).toEqual([
      { status: 'confirmed', email: 'noa@acme.example', linkedin_url: null, phone: null, verified_at: '2026-08-01T09:00:00Z' },
      { status: 'confirmed', email: 'noa@acme.example', linkedin_url: null, phone: '03-1', verified_at: '2026-12-05T09:00:00Z' },
    ]);
    // Added long ago, verified recently: the recent verification makes it a verified route.
    expect(leadScore(lead({}, [confirmed]), OFFERINGS, NOW).parts.decision_maker.level).toBe('verified_route');
  });

  it("does not count a suggestion that names no lead, nor another lead's people", () => {
    const people = scoredPeople(lead({}, [
      contact({ id: 9, lead_id: null, status: 'suggested', created_at: '2026-12-01T09:00:00Z' }),
      contact({ id: 10, lead_id: 99, status: 'suggested', created_at: '2026-12-01T09:00:00Z' }),
    ]));
    expect(people).toEqual([]);
    expect(leadScore(lead({}, [contact({ id: 9, lead_id: null, status: 'suggested' })]), OFFERINGS, NOW).parts.decision_maker.level).toBe('none');
  });
});

describe('scoreInputFor', () => {
  it('builds the card, facts with sources, the domain, template codes and the known offerings', () => {
    const input = scoreInputFor(lead({ flags: ['lower_priority'] }), OFFERINGS, NOW);
    expect(input.card).toEqual({
      trigger_kind: 'distributor_search', trigger_live: null, evidence_date: '2026-11-01', subsector_fit: 'priority', service_code: 'IL-1', flags: ['lower_priority'],
    });
    expect(input.facts).toEqual([{ field: 'revenue', url: 'https://acme.co.il/about' }]);
    expect(input.companyDomain).toBe('acme.co.il');
    expect(input.templateServiceCodes).toEqual(['IL-1']);
    expect([...input.offeringsByCode]).toEqual([['IL-1', { status: 'ready' }]]);
    expect(input.now).toBe(NOW);
  });

  it('drops values that are not in the domain lists and ages a hand-made lead from the day it was made', () => {
    const input = scoreInputFor(lead({ trigger_kind: 'rumour', subsector_fit: 'nope', evidence_date: null, version: null }), [], NOW);
    expect(input.card).toMatchObject({ trigger_kind: null, subsector_fit: null, evidence_date: '2026-11-20T09:00:00Z' });
    expect(input.templateServiceCodes).toEqual([]);
  });

  it('gives the score of computeScore: subsector, fresh trigger, ready offering, primary source', () => {
    const score = leadScore(lead(), OFFERINGS, NOW);
    expect(score.parts.subsector.points).toBe(25);
    expect(score.parts.trigger.points).toBe(25);
    expect(score.parts.service).toMatchObject({ level: 'ready', points: 20 });
    expect(score.parts.evidence.level).toBe('primary_source');
    expect(score.total).toBe(77);
    expect(score.tier).toBe('B');
  });
});
