// The review queue without the screen: each lead with its score, the order of a view, the filters and the choices
// the filters offer. Pure, so it is tested without rendering.

import type { Score } from '@ymt/domain';
import { leadScore, type LeadEvidence, type Offering } from '@/features/leads/index.ts';
import type { ReviewView } from './api.ts';

export interface QueueEntry {
  lead: LeadEvidence;
  score: Score;
}

/** Whose leads: everyone's, or the signed-in person's own. */
export type ReviewScope = 'all' | 'mine';

/** The value that stands for "none" in the owner and template filters. */
export const NONE = 'none';

export interface ReviewFilters {
  scope: ReviewScope;
  /** A profile id, or NONE for leads without an owner. */
  owner: string | null;
  /** A template id as text, or NONE for leads without a template. */
  template: string | null;
  /** A target country, as stored. */
  market: string | null;
  flag: string | null;
}

export const NO_FILTERS: ReviewFilters = { scope: 'all', owner: null, template: null, market: null, flag: null };

export function scoreQueue(leads: readonly LeadEvidence[], offerings: readonly Offering[], now: Date = new Date()): QueueEntry[] {
  return leads.map((lead) => ({ lead, score: leadScore(lead, offerings, now) }));
}

const time = (value: string | null) => (value === null ? 0 : Date.parse(value));

/**
 * Leads waiting for a decision: those whose quote was not found on the page last (DESIGN 7.3), then a trigger first,
 * then the higher score, then the older id (rule R-SCO-12). Deferred and rejected leads: the latest decision first.
 */
export function orderQueue(entries: readonly QueueEntry[], view: ReviewView): QueueEntry[] {
  const sorted = [...entries];
  if (view === 'deferred' || view === 'rejected') {
    return sorted.sort((a, b) => time(b.lead.decided_at) - time(a.lead.decided_at) || b.lead.id - a.lead.id);
  }
  const unconfirmed = (entry: QueueEntry) => (entry.lead.evidence_check === 'not_confirmed' ? 1 : 0);
  return sorted.sort((a, b) => unconfirmed(a) - unconfirmed(b)
    || Number(b.score.has_trigger) - Number(a.score.has_trigger)
    || b.score.total - a.score.total
    || a.lead.id - b.lead.id);
}

export function filterQueue(entries: readonly QueueEntry[], filters: ReviewFilters, me: string): QueueEntry[] {
  return entries.filter(({ lead }) => {
    if (filters.scope === 'mine' && lead.owner_id !== me) return false;
    if (filters.owner !== null && (filters.owner === NONE ? lead.owner_id !== null : lead.owner_id !== filters.owner)) return false;
    if (filters.template !== null && (filters.template === NONE ? lead.template !== null : String(lead.template?.id) !== filters.template)) return false;
    if (filters.market !== null && lead.target_country.toLowerCase() !== filters.market.toLowerCase()) return false;
    if (filters.flag !== null && !lead.flags.includes(filters.flag)) return false;
    return true;
  });
}

export function hasFilters(filters: ReviewFilters): boolean {
  return filters.owner !== null || filters.template !== null || filters.market !== null || filters.flag !== null || filters.scope !== 'all';
}

export interface FilterChoices {
  owners: { id: string; name: string }[];
  /** Some lead has no owner. */
  ownerless: boolean;
  templates: { id: string; code: string }[];
  /** Some lead has no template. */
  templateless: boolean;
  markets: string[];
  flags: string[];
}

const byText = (a: string, b: string) => a.localeCompare(b);

/** The values present in the view, so a filter never offers a choice that shows nothing. */
export function filterChoices(entries: readonly QueueEntry[]): FilterChoices {
  const owners = new Map<string, string>();
  const templates = new Map<string, string>();
  const markets = new Map<string, string>();
  const flags = new Set<string>();
  let ownerless = false;
  let templateless = false;
  for (const { lead } of entries) {
    if (lead.owner) owners.set(lead.owner.id, lead.owner.display_name);
    else if (lead.owner_id === null) ownerless = true;
    if (lead.template) templates.set(String(lead.template.id), lead.template.code);
    else templateless = true;
    const market = lead.target_country.trim();
    if (market !== '' && !markets.has(market.toLowerCase())) markets.set(market.toLowerCase(), market);
    for (const flag of lead.flags) flags.add(flag);
  }
  return {
    owners: [...owners].map(([id, name]) => ({ id, name })).sort((a, b) => byText(a.name, b.name)),
    ownerless,
    templates: [...templates].map(([id, code]) => ({ id, code })).sort((a, b) => byText(a.code, b.code)),
    templateless,
    markets: [...markets.values()].sort(byText),
    flags: [...flags].sort(byText),
  };
}

/** The lead to show after `id` leaves the list: the next one, else the one before, else none. */
export function nextAfter(entries: readonly QueueEntry[], id: number): number | null {
  const index = entries.findIndex((entry) => entry.lead.id === id);
  if (index === -1) return entries[0]?.lead.id ?? null;
  return entries[index + 1]?.lead.id ?? entries[index - 1]?.lead.id ?? null;
}
