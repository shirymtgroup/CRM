// What the score of a lead is computed from (rules R-SCO-01 to R-SCO-11), built from the lead as read with its
// evidence. Pure, so the same lead always gets the same score; `computeScore` itself lives in @ymt/domain.

import {
  OFFERING_STATUSES, SUBSECTOR_FITS, TRIGGER_KINDS, computeScore, normalizeDomain,
  type OfferingStatus, type Score, type ScoreInput, type ScoredPerson,
} from '@ymt/domain';
import type { LeadEvidence, Offering } from './api.ts';

function oneOf<Value extends string>(allowed: readonly Value[], value: string | null): Value | null {
  return allowed.find((item) => item === value) ?? null;
}

/**
 * People who count for decision-maker access (rule R-SCO-06), two lists joined as the old app did (and as
 * `peopleOfLead` in tools/score-parity does):
 * - the people linked to this lead that are not dismissed, counted as verified on the day they were added, phone ignored;
 * - the company's confirmed contacts that are verified, have a verification date and did not opt out.
 * A contact linked to the lead that is also a verified company contact is in both lists, with its own verification
 * time in the second. A suggestion that names no lead does not count for the company's leads.
 */
export function scoredPeople(lead: Pick<LeadEvidence, 'id' | 'company'>): ScoredPerson[] {
  const contacts = lead.company.contacts;
  const linked = contacts.filter((contact) => contact.lead_id === lead.id && contact.status !== 'dismissed')
    .map((contact): ScoredPerson => ({ status: contact.status, email: contact.email, linkedin_url: contact.linkedin_url, phone: null, verified_at: contact.created_at }));
  const verified = contacts.filter((contact) => contact.status === 'confirmed' && contact.verified && contact.verified_at !== null && contact.opted_out_at === null)
    .map((contact): ScoredPerson => ({ status: contact.status, email: contact.email, linkedin_url: contact.linkedin_url, phone: contact.phone, verified_at: contact.verified_at }));
  return [...linked, ...verified];
}

/** The input of `computeScore` for one lead. Values the database stores as text are checked against the domain lists. */
export function scoreInputFor(lead: LeadEvidence, offerings: readonly Offering[], now: Date = new Date()): ScoreInput {
  const offeringsByCode = new Map<string, { status: OfferingStatus }>();
  for (const offering of offerings) {
    const status = oneOf(OFFERING_STATUSES, offering.status);
    if (status) offeringsByCode.set(offering.code, { status });
  }
  return {
    card: {
      trigger_kind: oneOf(TRIGGER_KINDS, lead.trigger_kind),
      trigger_live: lead.trigger_live,
      // A lead without an evidence date (made by hand) is aged from the day it was made.
      evidence_date: lead.evidence_date ?? lead.created_at,
      subsector_fit: oneOf(SUBSECTOR_FITS, lead.subsector_fit),
      service_code: lead.service_code,
      flags: lead.flags,
    },
    people: scoredPeople(lead),
    facts: lead.company.facts.flatMap((fact) => (fact.source ? [{ field: fact.field, url: fact.source.url }] : [])),
    companyDomain: normalizeDomain(lead.company.website),
    templateServiceCodes: lead.version?.service_codes ?? [],
    offeringsByCode,
    now,
  };
}

export function leadScore(lead: LeadEvidence, offerings: readonly Offering[], now: Date = new Date()): Score {
  return computeScore(scoreInputFor(lead, offerings, now));
}
