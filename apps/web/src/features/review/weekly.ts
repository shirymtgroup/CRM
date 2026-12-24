// What the weekly review shows of a lead: the company's brief, and where a part of it was not written, what the search
// stored about the company. Pure, so it is tested without rendering.

import { textList, type LeadEvidence } from '@/features/leads/index.ts';
import { readBrief, type BriefAnswer } from '@/shared/lib/companyBrief.ts';

export interface WeeklyFact {
  answer: BriefAnswer | null;
  note: string | null;
  url: string | null;
}

export interface WeeklyCard {
  about: string;
  why: string;
  question: string | null;
  abroad: WeeklyFact;
  worth: { text: string | null; note: string | null; url: string | null };
  /** `basis` says what an answer without a written note rests on. */
  home: WeeklyFact & { basis: 'hq' | 'unit' | null };
  contact: { name: string; title: string | null } | null;
  /** An agent wrote the brief. */
  byAgent: boolean;
}

export function weeklyCard(lead: LeadEvidence): WeeklyCard {
  const { company } = lead;
  const brief = readBrief(company.brief);
  const markets = textList(company.customer_markets);
  const people = company.contacts.filter((person) => person.status !== 'dismissed');
  const person = people.find((item) => item.status === 'confirmed') ?? people[0];
  const basis = brief.home ? null : company.israel_connection === 'hq_israel' ? 'hq' : company.israel_connection === 'israeli_unit' ? 'unit' : null;
  return {
    about: brief.about ?? company.description ?? company.sector ?? company.industry,
    why: brief.why ?? lead.reason_to_act ?? lead.business_need,
    question: brief.question ?? (lead.unknowns.slice(0, 2).join(' · ') || null),
    abroad: {
      answer: brief.abroad ?? (company.export_proof === 'proven' ? 'yes' : null),
      note: brief.abroad_note ?? (markets.join(', ') || null),
      url: brief.abroad_url ?? null,
    },
    worth: { text: brief.worth ?? null, note: brief.worth_note ?? null, url: brief.worth_url ?? null },
    // The place of the headquarters is the best sign there is; a unit in Israel says nothing about who decides.
    home: { answer: brief.home ?? (basis === 'hq' ? 'yes' : basis === 'unit' ? 'check' : null), note: brief.home_note ?? null, url: brief.home_url ?? null, basis },
    contact: person ? { name: person.full_name, title: person.job_title } : null,
    byAgent: brief.via_agent === true,
  };
}

export type WeeklyOutcome = 'accept' | 'verify' | 'reject';
export const WEEKLY_OUTCOMES: readonly WeeklyOutcome[] = ['accept', 'verify', 'reject'];

/** One decision of this meeting, for the summary at its end. */
export interface WeeklyDecisionMade {
  leadId: number;
  company: string;
  outcome: WeeklyOutcome;
  /** Who takes it; none for a company that does not fit. */
  owner: string | null;
}
