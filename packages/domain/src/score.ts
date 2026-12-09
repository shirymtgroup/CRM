// The 0–100 score of a lead card. A search only picks levels and cites evidence; this file turns levels into points,
// so a score is reproducible and every point can be traced. It is computed when read, because trigger age and
// contact verification change with time.
import type { DecisionMakerLevel, EvidenceLevel, OfferingStatus, ScoreTier, ServiceFitLevel, SubsectorFit, TriggerKind } from './enums.ts';

const DAY_MS = 86_400_000;
const FULL_TRIGGER_DAYS = 183; // up to 6 months: full points
const HALF_TRIGGER_DAYS = 365; // 6–12 months: half; older: background only
const CONTACT_FRESH_DAYS = 30; // a role verified more than 30 days ago no longer counts as verified
const LOWER_PRIORITY_DEDUCTION = 10;

export const TIER_A = 80;
export const TIER_B = 65;

const SUBSECTOR_POINTS: Record<SubsectorFit, number> = { priority: 25, shepha_sector: 20, accepted_model: 12, distributor_or_service: 5, unknown: 0 };
const TRIGGER_POINTS: Record<TriggerKind, number> = {
  distributor_search: 25, mou: 25, market_office_or_hire: 25, regulatory: 25,
  trade_show: 20, delegation: 20, job_posting: 18, statement: 10, none: 0,
};
const SERVICE_POINTS: Record<OfferingStatus, number> = { ready: 20, in_build: 12, in_review: 12, not_offered: 0 };
const OTHER_TEMPLATE_SERVICE_POINTS = 8;
const DECISION_MAKER_POINTS: Record<DecisionMakerLevel, number> = { verified_route: 20, route_unverified: 14, named_no_route: 8, general_route: 4, none: 0 };
const EVIDENCE_POINTS: Record<EvidenceLevel, number> = { two_sources: 10, primary_source: 7, secondary_only: 4, contradicting_or_missing: 0 };
/** Official primary sources for the evidence-quality part (besides the company's own website). */
const PRIMARY_SOURCE_DOMAINS = ['gov.il', 'tase.co.il', 'maya.tase.co.il', 'export.gov.il', 'mca.gov.in', 'zaubacorp.com', 'bis.gov.in', 'cdsco.gov.in'];
/** Facts that decide a card: they should be confirmed by two independent sources. */
const KEY_FACT_FIELDS = ['revenue', 'employees', 'israel_connection', 'export_proof'];

export interface ScoredCard {
  trigger_kind: TriggerKind | null;
  /** Live-type triggers: true still live, false gone on the review day, null not checked yet. */
  trigger_live: boolean | null;
  /** Publication date of the evidence (YYYY-MM-DD or a full timestamp). */
  evidence_date: string;
  subsector_fit: SubsectorFit | null;
  service_code: string | null;
  flags: readonly string[];
}

/** A person who counts for decision-maker access: a suggested contact or a verified company contact. */
export interface ScoredPerson {
  status: string;
  email: string | null;
  linkedin_url: string | null;
  phone: string | null;
  verified_at: string | null;
}

export interface ScoredFact { field: string; url: string }

export interface ScoreInput {
  card: ScoredCard;
  people: readonly ScoredPerson[];
  facts: readonly ScoredFact[];
  companyDomain: string | null;
  /** Offering codes of the card's search template version. */
  templateServiceCodes: readonly string[];
  offeringsByCode: ReadonlyMap<string, { status: OfferingStatus }>;
  now?: Date;
}

export interface ScorePart<Level extends string> { level: Level; points: number; max: number }

export interface Score {
  total: number;
  tier: ScoreTier;
  parts: {
    subsector: ScorePart<SubsectorFit>;
    trigger: ScorePart<TriggerKind> & { factor: number };
    decision_maker: ScorePart<DecisionMakerLevel>;
    service: ScorePart<ServiceFitLevel>;
    evidence: ScorePart<EvidenceLevel>;
  };
  deduction: number;
  has_trigger: boolean;
}

function ageInDays(date: string, now: Date): number {
  return (now.getTime() - Date.parse(date.length === 10 ? `${date}T00:00:00Z` : date)) / DAY_MS;
}

function hostOf(url: string): string | null {
  return URL.canParse(url) ? new URL(url).hostname.toLowerCase().replace(/^www\./, '') : null;
}

function isPrimary(host: string | null, companyDomain: string | null): boolean {
  if (host === null) return false;
  if (companyDomain && (host === companyDomain || host.endsWith(`.${companyDomain}`))) return true;
  return PRIMARY_SOURCE_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/** Trigger points × age (and 0 when a live-type trigger was found gone on the review day). */
export function triggerPoints(card: Pick<ScoredCard, 'trigger_kind' | 'trigger_live' | 'evidence_date'>, now: Date) {
  const kind = card.trigger_kind ?? 'none';
  if (kind === 'none' || card.trigger_live === false) return { level: kind, points: 0, factor: 0 };
  const age = ageInDays(card.evidence_date, now);
  const factor = age <= FULL_TRIGGER_DAYS ? 1 : age <= HALF_TRIGGER_DAYS ? 0.5 : 0;
  return { level: kind, points: TRIGGER_POINTS[kind] * factor, factor };
}

/** True for a verified trigger of the top two groups within 6 months: what "strong" means for a below-floor company. */
export function isStrongTrigger(card: Pick<ScoredCard, 'trigger_kind' | 'trigger_live' | 'evidence_date'>, now: Date): boolean {
  const { points, factor } = triggerPoints(card, now);
  return factor === 1 && points >= TRIGGER_POINTS.trade_show;
}

/** Decision-maker access from the people a search suggested (or the owner confirmed). */
export function decisionMakerLevel(people: readonly ScoredPerson[], now: Date): DecisionMakerLevel {
  const named = people.filter((person) => person.status !== 'dismissed');
  if (named.length === 0) return 'none';
  const withRoute = named.filter((person) => person.email || person.linkedin_url || person.phone);
  if (withRoute.length === 0) return 'named_no_route';
  const fresh = withRoute.some((person) => person.verified_at !== null && ageInDays(person.verified_at, now) <= CONTACT_FRESH_DAYS);
  return fresh ? 'verified_route' : 'route_unverified';
}

/** Evidence quality from the cited facts of the company. */
export function evidenceLevel(facts: readonly ScoredFact[], companyDomain: string | null): EvidenceLevel {
  if (facts.length === 0) return 'contradicting_or_missing';
  const hostsByField = new Map<string, Set<string | null>>();
  for (const fact of facts) {
    if (!KEY_FACT_FIELDS.includes(fact.field)) continue;
    const hosts = hostsByField.get(fact.field) ?? new Set<string | null>();
    hosts.add(hostOf(fact.url));
    hostsByField.set(fact.field, hosts);
  }
  if (hostsByField.size > 0 && [...hostsByField.values()].every((hosts) => hosts.size >= 2)) return 'two_sources';
  if (facts.some((fact) => isPrimary(hostOf(fact.url), companyDomain))) return 'primary_source';
  return 'secondary_only';
}

/** Fit to our offering: the template's own offering (by its status), another template's, or none. */
export function serviceLevel(
  serviceCode: string | null,
  templateServiceCodes: readonly string[],
  offeringsByCode: ReadonlyMap<string, { status: OfferingStatus }>,
): { level: ServiceFitLevel; points: number } {
  const offering = serviceCode ? offeringsByCode.get(serviceCode) : undefined;
  if (!serviceCode || !offering) return { level: 'none', points: 0 };
  if (!templateServiceCodes.includes(serviceCode)) return { level: 'other_template', points: OTHER_TEMPLATE_SERVICE_POINTS };
  return { level: offering.status, points: SERVICE_POINTS[offering.status] };
}

export function tierOf(total: number): ScoreTier {
  if (total >= TIER_A) return 'A';
  if (total >= TIER_B) return 'B';
  return 'C';
}

export function computeScore({ card, people, facts, companyDomain, templateServiceCodes, offeringsByCode, now = new Date() }: ScoreInput): Score {
  const trigger = triggerPoints(card, now);
  const subsectorLevel = card.subsector_fit ?? 'unknown';
  const decisionMaker = decisionMakerLevel(people, now);
  const service = serviceLevel(card.service_code, templateServiceCodes, offeringsByCode);
  const evidence = evidenceLevel(facts, companyDomain);
  const parts: Score['parts'] = {
    subsector: { level: subsectorLevel, points: SUBSECTOR_POINTS[subsectorLevel], max: 25 },
    trigger: { level: trigger.level, points: trigger.points, factor: trigger.factor, max: 25 },
    decision_maker: { level: decisionMaker, points: DECISION_MAKER_POINTS[decisionMaker], max: 20 },
    service: { level: service.level, points: service.points, max: 20 },
    evidence: { level: evidence, points: EVIDENCE_POINTS[evidence], max: 10 },
  };
  const deduction = card.flags.includes('lower_priority') ? LOWER_PRIORITY_DEDUCTION : 0;
  const sum = Object.values(parts).reduce((total, part) => total + part.points, 0);
  const total = Math.max(0, Math.round(sum - deduction));
  return { total, tier: tierOf(total), parts, deduction, has_trigger: trigger.points > 0 };
}
