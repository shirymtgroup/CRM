import { describe, expect, it } from 'vitest';
import { computeScore, decisionMakerLevel, evidenceLevel, isStrongTrigger, serviceLevel, tierOf, triggerPoints } from '../src/score.ts';
import type { ScoredCard, ScoredPerson } from '../src/score.ts';

const now = new Date('2026-12-01T00:00:00Z');
const card = (over: Partial<ScoredCard> = {}): ScoredCard => ({
  trigger_kind: 'distributor_search', trigger_live: null, evidence_date: '2026-11-01', subsector_fit: 'priority',
  service_code: 'IL-1', flags: [], ...over,
});
const person = (over: Partial<ScoredPerson> = {}): ScoredPerson => ({
  status: 'proposed', email: 'a@b.example', linkedin_url: null, phone: null, verified_at: '2026-11-20T00:00:00Z', ...over,
});
const offerings = new Map([['IL-1', { status: 'ready' as const }], ['IL-2', { status: 'in_build' as const }], ['GL-1', { status: 'not_offered' as const }]]);

describe('trigger points', () => {
  it('gives full points up to 6 months, half up to 12, none after', () => {
    expect(triggerPoints(card({ evidence_date: '2026-06-01' }), now)).toMatchObject({ points: 25, factor: 1 });
    expect(triggerPoints(card({ evidence_date: '2026-05-01' }), now)).toMatchObject({ points: 12.5, factor: 0.5 });
    expect(triggerPoints(card({ evidence_date: '2025-11-01' }), now)).toMatchObject({ points: 0, factor: 0 });
  });
  it('gives nothing for no trigger or a live trigger that is gone', () => {
    expect(triggerPoints(card({ trigger_kind: null }), now)).toEqual({ level: 'none', points: 0, factor: 0 });
    expect(triggerPoints(card({ trigger_kind: 'job_posting', trigger_live: false }), now).points).toBe(0);
    expect(triggerPoints(card({ trigger_kind: 'job_posting', trigger_live: true }), now).points).toBe(18);
  });
  it('accepts a full timestamp as the evidence date', () => {
    expect(triggerPoints(card({ evidence_date: '2026-11-01T10:00:00Z' }), now).factor).toBe(1);
  });
  it('calls a trigger strong only for the top two groups within 6 months', () => {
    expect(isStrongTrigger(card({ trigger_kind: 'trade_show' }), now)).toBe(true);
    expect(isStrongTrigger(card({ trigger_kind: 'job_posting' }), now)).toBe(false);
    expect(isStrongTrigger(card({ trigger_kind: 'mou', evidence_date: '2026-05-01' }), now)).toBe(false);
  });
});

describe('decision-maker access', () => {
  it('walks the levels', () => {
    expect(decisionMakerLevel([], now)).toBe('none');
    expect(decisionMakerLevel([person({ status: 'dismissed' })], now)).toBe('none');
    expect(decisionMakerLevel([person({ email: null })], now)).toBe('named_no_route');
    expect(decisionMakerLevel([person({ verified_at: '2026-10-01T00:00:00Z' })], now)).toBe('route_unverified');
    expect(decisionMakerLevel([person({ verified_at: null, email: null, phone: '1' })], now)).toBe('route_unverified');
    expect(decisionMakerLevel([person()], now)).toBe('verified_route');
  });
});

describe('evidence quality', () => {
  it('needs two independent hosts for every key fact to reach the top level', () => {
    expect(evidenceLevel([], null)).toBe('contradicting_or_missing');
    expect(evidenceLevel([{ field: 'revenue', url: 'https://a.example/x' }, { field: 'revenue', url: 'https://b.example/y' }], null)).toBe('two_sources');
    expect(evidenceLevel([{ field: 'revenue', url: 'https://a.example/x' }, { field: 'revenue', url: 'https://www.a.example/y' }], null)).toBe('secondary_only');
  });
  it('counts the company site and official registries as primary', () => {
    expect(evidenceLevel([{ field: 'other', url: 'https://shop.acme.co.il/about' }], 'acme.co.il')).toBe('primary_source');
    expect(evidenceLevel([{ field: 'other', url: 'https://www.gov.il/x' }], null)).toBe('primary_source');
    expect(evidenceLevel([{ field: 'other', url: 'not a url' }], 'acme.co.il')).toBe('secondary_only');
  });
});

describe('service fit', () => {
  it('scores the template own offering by status, another template lower, unknown nothing', () => {
    expect(serviceLevel('IL-1', ['IL-1'], offerings)).toEqual({ level: 'ready', points: 20 });
    expect(serviceLevel('IL-2', ['IL-2'], offerings)).toEqual({ level: 'in_build', points: 12 });
    expect(serviceLevel('GL-1', ['GL-1'], offerings)).toEqual({ level: 'not_offered', points: 0 });
    expect(serviceLevel('IL-1', [], offerings)).toEqual({ level: 'other_template', points: 8 });
    expect(serviceLevel('ZZ-9', ['ZZ-9'], offerings)).toEqual({ level: 'none', points: 0 });
    expect(serviceLevel(null, [], offerings)).toEqual({ level: 'none', points: 0 });
  });
});

describe('the whole score', () => {
  const facts = [{ field: 'revenue', url: 'https://a.example/x' }, { field: 'revenue', url: 'https://b.example/y' }];
  it('adds the five parts to 100 at best', () => {
    const score = computeScore({ card: card(), people: [person()], facts, companyDomain: null, templateServiceCodes: ['IL-1'], offeringsByCode: offerings, now });
    expect(score).toMatchObject({ total: 100, tier: 'A', deduction: 0, has_trigger: true });
  });
  it('takes 10 off a lower-priority card and never goes below zero', () => {
    const score = computeScore({ card: card({ flags: ['lower_priority'] }), people: [person()], facts, companyDomain: null, templateServiceCodes: ['IL-1'], offeringsByCode: offerings, now });
    expect(score.total).toBe(90);
    const empty = computeScore({ card: card({ trigger_kind: null, subsector_fit: null, service_code: null, flags: ['lower_priority'] }), people: [], facts: [], companyDomain: null, templateServiceCodes: [], offeringsByCode: offerings, now });
    expect(empty).toMatchObject({ total: 0, tier: 'C', has_trigger: false });
  });
  it('uses the current time when none is given', () => {
    const fresh = card({ evidence_date: new Date().toISOString().slice(0, 10) });
    expect(computeScore({ card: fresh, people: [], facts: [], companyDomain: null, templateServiceCodes: [], offeringsByCode: offerings }).parts.trigger.factor).toBe(1);
  });
  it('sets the tiers at 80 and 65', () => {
    expect([tierOf(80), tierOf(79), tierOf(65), tierOf(64)]).toEqual(['A', 'B', 'B', 'C']);
  });
});
