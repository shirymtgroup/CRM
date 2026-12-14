// The criteria of a search template as the form edits them, and the checks the database makes on them
// (private.parse_criteria and public.save_search_template in migration 10; rules R-TPL-01 to R-TPL-08), so a problem
// is explained next to its field before anything is sent. Lists are edited one item per line.

import { NEED_TYPES, SECTORS } from '@ymt/domain';
import type { Json } from '@/shared/supabase/index.ts';

export type NeedTypeValue = (typeof NEED_TYPES)[number];
export type SectorValue = (typeof SECTORS)[number];

/** Sectors a template can ask for ("unknown" is a classification, not a wish). */
export const CHOOSABLE_SECTORS: readonly SectorValue[] = SECTORS.filter((sector) => sector !== 'unknown');

/** Length limits, as the database checks them. max: characters; maxItems: lines of a list; itemMax: characters of a line. */
export const LIMITS = {
  code: { max: 12 },
  name: { max: 120 },
  target_countries: { maxItems: 20, itemMax: 100 },
  extra_needs: { maxItems: 30, itemMax: 300 },
  accept_rule: { max: 3000 },
  false_positives: { maxItems: 50, itemMax: 500 },
  extra_sectors: { maxItems: 30, itemMax: 200 },
  search_terms: { maxItems: 60, itemMax: 300 },
  exclusions: { maxItems: 200, itemMax: 300 },
  proposed_service: { max: 300 },
  service_codes: { maxItems: 60 },
  instructions: { max: 20000 },
  change_note: { max: 3000 },
} as const;

export const CODE_PATTERN = /^[A-Z0-9]{2,12}$/;
export const MIN_BATCH = 10;
export const MAX_BATCH = 20;
export const MIN_FRESHNESS = 7;
export const MAX_FRESHNESS = 1095;

export const LIST_FIELDS = ['target_countries', 'extra_needs', 'false_positives', 'extra_sectors', 'search_terms', 'exclusions'] as const;
export type ListField = (typeof LIST_FIELDS)[number];
export const NUMBER_FIELDS = ['employees_min', 'employees_max', 'revenue_min_usd', 'revenue_max_usd', 'revenue_floor_usd'] as const;
export type NumberField = (typeof NUMBER_FIELDS)[number];
export const TEXT_FIELDS = ['accept_rule', 'proposed_service', 'instructions'] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

/** The criteria as stored in one version. */
export interface Criteria {
  target_countries: string[];
  need_types: NeedTypeValue[];
  extra_needs: string[];
  accept_rule: string;
  false_positives: string[];
  employees_min: number | null;
  employees_max: number | null;
  revenue_min_usd: number | null;
  revenue_max_usd: number | null;
  revenue_floor_usd: number | null;
  sectors: SectorValue[];
  extra_sectors: string[];
  search_terms: string[];
  exclusions: string[];
  proposed_service: string;
  service_codes: string[];
  instructions: string;
}

/** The criteria while they are edited: lists as text with one item per line, numbers as typed. */
export type CriteriaDraft = Record<ListField | NumberField | TextField, string> & {
  need_types: NeedTypeValue[];
  sectors: SectorValue[];
  service_codes: string[];
};

export type CriteriaField = keyof CriteriaDraft;

/** The four read-first blocks of a template page; each is edited on its own. */
export const SECTIONS = {
  what: ['target_countries', 'need_types', 'extra_needs', 'accept_rule', 'false_positives'],
  company: ['employees_min', 'employees_max', 'revenue_min_usd', 'revenue_max_usd', 'revenue_floor_usd', 'sectors', 'extra_sectors'],
  search: ['search_terms', 'exclusions', 'instructions'],
  offer: ['proposed_service', 'service_codes'],
} as const satisfies Record<string, readonly CriteriaField[]>;
export type SectionKey = keyof typeof SECTIONS;
export const SECTION_KEYS = Object.keys(SECTIONS) as SectionKey[];

const texts = (value: Json | undefined): string[] => (Array.isArray(value)
  ? value.filter((item): item is string => typeof item === 'string')
  : []);

/** The stored lists of a version row read as criteria; anything that is not one of the known values is left out. */
export function criteriaOf(row: {
  target_countries: Json; need_types: Json; extra_needs: Json; accept_rule: string; false_positives: Json; employees_min: number | null;
  employees_max: number | null; revenue_min_usd: number | null; revenue_max_usd: number | null; revenue_floor_usd: number | null; sectors: Json;
  extra_sectors: Json; search_terms: Json; exclusions: Json; proposed_service: string; service_codes: Json; instructions: string;
}): Criteria {
  return {
    target_countries: texts(row.target_countries),
    need_types: texts(row.need_types).flatMap((need) => NEED_TYPES.filter((item) => item === need)),
    extra_needs: texts(row.extra_needs),
    accept_rule: row.accept_rule,
    false_positives: texts(row.false_positives),
    employees_min: row.employees_min,
    employees_max: row.employees_max,
    revenue_min_usd: row.revenue_min_usd,
    revenue_max_usd: row.revenue_max_usd,
    revenue_floor_usd: row.revenue_floor_usd,
    sectors: texts(row.sectors).flatMap((sector) => SECTORS.filter((item) => item === sector)),
    extra_sectors: texts(row.extra_sectors),
    search_terms: texts(row.search_terms),
    exclusions: texts(row.exclusions),
    proposed_service: row.proposed_service,
    service_codes: texts(row.service_codes),
    instructions: row.instructions,
  };
}

export const EMPTY_CRITERIA: Criteria = {
  target_countries: [], need_types: [], extra_needs: [], accept_rule: '', false_positives: [], employees_min: null, employees_max: null,
  revenue_min_usd: null, revenue_max_usd: null, revenue_floor_usd: null, sectors: [], extra_sectors: [], search_terms: [], exclusions: [],
  proposed_service: '', service_codes: [], instructions: '',
};

export function toDraft(criteria: Criteria): CriteriaDraft {
  const number = (value: number | null) => (value === null ? '' : String(value));
  return {
    target_countries: criteria.target_countries.join('\n'),
    need_types: [...criteria.need_types],
    extra_needs: criteria.extra_needs.join('\n'),
    accept_rule: criteria.accept_rule,
    false_positives: criteria.false_positives.join('\n'),
    employees_min: number(criteria.employees_min),
    employees_max: number(criteria.employees_max),
    revenue_min_usd: number(criteria.revenue_min_usd),
    revenue_max_usd: number(criteria.revenue_max_usd),
    revenue_floor_usd: number(criteria.revenue_floor_usd),
    sectors: [...criteria.sectors],
    extra_sectors: criteria.extra_sectors.join('\n'),
    search_terms: criteria.search_terms.join('\n'),
    exclusions: criteria.exclusions.join('\n'),
    proposed_service: criteria.proposed_service,
    service_codes: [...criteria.service_codes],
    instructions: criteria.instructions,
  };
}

/** The non-empty lines of a list field, trimmed. */
export const linesOf = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter((line) => line !== '');

/** A whole number of 0 or more as typed ("1,000", "$2M" is not one): null when empty, undefined when not a number. */
export function wholeNumber(text: string): number | null | undefined {
  const cleaned = text.replace(/[\s,$]/g, '');
  if (cleaned === '') return null;
  if (!/^\d{1,16}$/.test(cleaned)) return undefined;
  const value = Number(cleaned);
  return value <= 9e15 ? value : undefined;
}

/** The criteria to send. Call only when `criteriaProblems` found nothing. */
export function fromDraft(draft: CriteriaDraft): Criteria {
  const number = (field: NumberField) => wholeNumber(draft[field]) ?? null;
  return {
    target_countries: linesOf(draft.target_countries),
    need_types: [...draft.need_types],
    extra_needs: [...new Set(linesOf(draft.extra_needs))],
    accept_rule: draft.accept_rule.trim(),
    false_positives: linesOf(draft.false_positives),
    employees_min: number('employees_min'),
    employees_max: number('employees_max'),
    revenue_min_usd: number('revenue_min_usd'),
    revenue_max_usd: number('revenue_max_usd'),
    revenue_floor_usd: number('revenue_floor_usd'),
    sectors: [...draft.sectors],
    extra_sectors: [...new Set(linesOf(draft.extra_sectors))],
    search_terms: linesOf(draft.search_terms),
    exclusions: linesOf(draft.exclusions),
    proposed_service: draft.proposed_service.trim(),
    service_codes: [...draft.service_codes],
    instructions: draft.instructions.trim(),
  };
}

export type Problem =
  | { problem: 'required' }
  | { problem: 'needOne' }
  | { problem: 'notNumber' }
  | { problem: 'minAboveMax' }
  | { problem: 'tooLong'; count: number; max: number }
  | { problem: 'lineTooLong'; line: number; count: number; max: number }
  | { problem: 'tooManyLines'; count: number; max: number }
  | { problem: 'tooMany'; count: number; max: number }
  | { problem: 'code' }
  | { problem: 'range'; min: number; max: number };

export type Problems = Partial<Record<CriteriaField, Problem>>;

function listProblem(text: string, limit: { maxItems: number; itemMax: number }): Problem | undefined {
  const lines = text.split('\n');
  const long = lines.findIndex((line) => line.trim().length > limit.itemMax);
  if (long !== -1) return { problem: 'lineTooLong', line: long + 1, count: lines[long]?.trim().length ?? 0, max: limit.itemMax };
  const count = linesOf(text).length;
  return count > limit.maxItems ? { problem: 'tooManyLines', count, max: limit.maxItems } : undefined;
}

function textProblem(text: string, max: number, required: boolean): Problem | undefined {
  const count = text.trim().length;
  if (required && count === 0) return { problem: 'required' };
  return count > max ? { problem: 'tooLong', count, max } : undefined;
}

/** The first problem of each field, as the database would refuse it. Empty when the criteria can be saved. */
export function criteriaProblems(draft: CriteriaDraft): Problems {
  const found: Problems = {};
  const set = (field: CriteriaField, problem: Problem | undefined) => {
    if (problem && !found[field]) found[field] = problem;
  };
  for (const field of LIST_FIELDS) set(field, listProblem(draft[field], LIMITS[field]));
  if (linesOf(draft.target_countries).length === 0) set('target_countries', { problem: 'required' });
  if (draft.need_types.length === 0 && linesOf(draft.extra_needs).length === 0) set('need_types', { problem: 'needOne' });
  set('accept_rule', textProblem(draft.accept_rule, LIMITS.accept_rule.max, true));
  set('proposed_service', textProblem(draft.proposed_service, LIMITS.proposed_service.max, true));
  set('instructions', textProblem(draft.instructions, LIMITS.instructions.max, false));
  if (draft.service_codes.length > LIMITS.service_codes.maxItems) {
    set('service_codes', { problem: 'tooMany', count: draft.service_codes.length, max: LIMITS.service_codes.maxItems });
  }
  for (const field of NUMBER_FIELDS) if (wholeNumber(draft[field]) === undefined) set(field, { problem: 'notNumber' });
  const pairs: [NumberField, NumberField][] = [['employees_min', 'employees_max'], ['revenue_min_usd', 'revenue_max_usd']];
  for (const [min, max] of pairs) {
    const low = wholeNumber(draft[min]);
    const high = wholeNumber(draft[max]);
    if (typeof low === 'number' && typeof high === 'number' && low > high) set(min, { problem: 'minAboveMax' });
  }
  return found;
}

/** The problems of a note that goes with a new version (required, at most 3,000). */
export function changeNoteProblem(note: string): Problem | undefined {
  return textProblem(note, LIMITS.change_note.max, true);
}

export function codeProblem(code: string): Problem | undefined {
  if (code.trim() === '') return { problem: 'required' };
  return CODE_PATTERN.test(code.trim()) ? undefined : { problem: 'code' };
}

export function nameProblem(name: string): Problem | undefined {
  return textProblem(name, LIMITS.name.max, true);
}

/** A whole number within a range, typed in a settings field. */
export function rangeProblem(text: string, min: number, max: number): Problem | undefined {
  const value = wholeNumber(text);
  if (value === null) return { problem: 'required' };
  return value === undefined || value < min || value > max ? { problem: 'range', min, max } : undefined;
}

/** The sections whose fields have a problem, in page order. */
export function sectionsWithProblems(problems: Problems): SectionKey[] {
  return SECTION_KEYS.filter((section) => SECTIONS[section].some((field: CriteriaField) => problems[field] !== undefined));
}

/** Whether two drafts would save the same criteria. */
export function sameCriteria(a: CriteriaDraft, b: CriteriaDraft): boolean {
  return JSON.stringify(fromDraft(a)) === JSON.stringify(fromDraft(b));
}
