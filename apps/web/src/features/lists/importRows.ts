// Reading a CSV of companies into rows for a watch list or SHEPHA's list: which column is which (guessed from the
// headers, changeable), the rows that can go in, and the reason a row cannot. The checks mirror the database
// (rules R-WL-01, R-WL-02), so the person fixes the file before anything is sent.

import { normalizeDomain } from '@ymt/domain';

export const MAX_IMPORT_ROWS = 5000;
/** Rows per request: card rows can be long. */
export const IMPORT_CHUNK = 500;

export const WATCH_TARGETS = ['name', 'website', 'country', 'notes'] as const;
export type WatchTarget = (typeof WATCH_TARGETS)[number];
export const SHEPHA_TARGETS = ['name', 'website', 'registry_number', 'note'] as const;
export type ShephaTarget = (typeof SHEPHA_TARGETS)[number];

/** Column index per target; null when the file has no such column. */
export type Mapping<Target extends string> = Record<Target, number | null>;

const LIMITS: Record<WatchTarget | ShephaTarget, number> = { name: 200, website: 300, country: 100, notes: 5000, registry_number: 40, note: 300 };

// Exact headers (Apollo, Lusha and our own template) are tried first, so a person's "First Name" or "Country" column
// is not taken by mistake; then any header with a telling word, in English or Hebrew.
const EXACT: Record<WatchTarget | ShephaTarget, RegExp> = {
  name: /^(company|company name|organization( name)?|account name|name|שם החברה|חברה|שם)$/i,
  website: /^(website|company website|company domain|domain|אתר)$/i,
  country: /^(company country|country|hq country|מדינה)$/i,
  notes: /^(notes?|הערות?)$/i,
  registry_number: /^(registry number|company number|ח\.?פ\.?|מספר חברה)$/i,
  note: /^(notes?|הערות?)$/i,
};
const GUESSES: Record<WatchTarget | ShephaTarget, RegExp> = {
  name: /^(?!.*(first|last) name).*(name|company|שם|חברה)/i,
  website: /web|site|url|domain|אתר/i,
  country: /country|מדינה/i,
  notes: /note|remark|comment|הערה|הערות|תיאור/i,
  registry_number: /registry|registration|ח"?פ|מספר/i,
  note: /note|remark|comment|הערה|הערות/i,
};

export function guessMapping<Target extends WatchTarget | ShephaTarget>(header: readonly string[], targets: readonly Target[]): Mapping<Target> {
  const used = new Set<number>();
  const mapping: Partial<Mapping<Target>> = {};
  for (const target of targets) {
    const free = (index: number) => !used.has(index);
    let index = header.findIndex((title, i) => free(i) && EXACT[target].test(title.trim()));
    if (index === -1) index = header.findIndex((title, i) => free(i) && GUESSES[target].test(title));
    if (index !== -1) used.add(index);
    mapping[target] = index === -1 ? null : index;
  }
  return mapping as Mapping<Target>;
}

/** Card columns the database reads from a watch-list row when it is sent to Review. */
export const CARD_HEADERS: readonly string[] = [
  'Card status', 'Agent', 'Evidence URL', 'Evidence title', 'Evidence date', 'Evidence quote', 'Registry number', 'HQ country', 'Industry',
  'Israel connection', 'Incorporation country', 'Parent company', 'Business unit', 'Business model', 'Secondary model', 'Sector', 'Subsector',
  'Customer types', 'Customer markets', 'Employees min', 'Employees max', 'Employees as of', 'Revenue USD min', 'Revenue USD max',
  'Revenue fiscal year', 'Revenue basis', 'Revenue as reported', 'Ownership', 'Proven export', 'Description', 'Company notes', 'General email',
  'General phone', 'LinkedIn company page', 'Contact page', 'Routes source', 'Other names', 'Flags', 'Missing facts', 'Relationship role',
  'Target country', 'Need type', 'Business need', 'Agent verdict', 'Verdict reason', 'Reason to act now', 'Trigger', 'Trigger strength',
  'Subsector fit', 'Service code', 'Proposed service', 'Lead originator',
];
/** Columns of contacts and progress: the database refuses them (importing those is not built yet), so they are left out. */
export const PROGRESS_HEADERS: readonly string[] = [
  'Contacts (data)', 'Messages (data)', 'Meetings (data)', 'Decision reason', 'Decision note', 'Decided on', 'Come back on', 'Deal stage', 'Deal status',
  'Close reason', 'Close note', 'Next step', 'Next step date',
];

export type RowProblem =
  | { problem: 'noName' }
  | { problem: 'website'; value: string }
  | { problem: 'tooLong'; field: WatchTarget | ShephaTarget; max: number };

export interface ReadRow<Row> {
  /** 1-based line of the file (the header is line 1). */
  line: number;
  row: Row | null;
  problem: RowProblem | null;
}

export interface WatchRow {
  name: string;
  website: string | null;
  country: string | null;
  notes: string | null;
  card_data: Record<string, string> | null;
}

export interface ShephaRow {
  name: string;
  website: string | null;
  registry_number: string | null;
  note: string | null;
}

const cell = (row: readonly string[], index: number | null): string | null => {
  if (index === null) return null;
  const value = (row[index] ?? '').trim();
  return value === '' ? null : value;
};

/** True when the file's rows are all empty cells. */
const blank = (row: readonly string[]) => row.every((value) => value.trim() === '');

function checkCells<Target extends WatchTarget | ShephaTarget>(values: Record<Target, string | null>): RowProblem | null {
  if (!values['name' as Target]) return { problem: 'noName' };
  for (const [field, value] of Object.entries(values) as [Target, string | null][]) {
    if (value !== null && value.length > LIMITS[field]) return { problem: 'tooLong', field, max: LIMITS[field] };
  }
  const website = values['website' as Target];
  if (website && normalizeDomain(website) === null) return { problem: 'website', value: website };
  return null;
}

/** Card columns the file has: [header, index]; progress columns found are returned apart. */
export function cardColumnsOf(header: readonly string[]): { card: [string, number][]; progress: string[] } {
  const card: [string, number][] = [];
  const progress: string[] = [];
  header.forEach((title, index) => {
    const name = title.trim();
    if (CARD_HEADERS.includes(name)) card.push([name, index]);
    else if (PROGRESS_HEADERS.includes(name)) progress.push(name);
  });
  return { card, progress };
}

export function readWatchRows(rows: readonly string[][], mapping: Mapping<WatchTarget>): ReadRow<WatchRow>[] {
  const header = rows[0] ?? [];
  const { card } = cardColumnsOf(header);
  const result: ReadRow<WatchRow>[] = [];
  rows.slice(1).forEach((row, index) => {
    if (blank(row)) return;
    const values: Record<WatchTarget, string | null> = {
      name: cell(row, mapping.name), website: cell(row, mapping.website), country: cell(row, mapping.country), notes: cell(row, mapping.notes),
    };
    const problem = checkCells(values);
    const cardData = Object.fromEntries(card.map(([title, column]) => [title, cell(row, column)]).filter((pair): pair is [string, string] => pair[1] !== null));
    result.push({
      line: index + 2,
      problem,
      row: problem ? null : { name: values.name ?? '', website: values.website, country: values.country, notes: values.notes,
        card_data: Object.keys(cardData).length === 0 ? null : cardData },
    });
  });
  return result;
}

export function readShephaRows(rows: readonly string[][], mapping: Mapping<ShephaTarget>): ReadRow<ShephaRow>[] {
  const result: ReadRow<ShephaRow>[] = [];
  rows.slice(1).forEach((row, index) => {
    if (blank(row)) return;
    const values: Record<ShephaTarget, string | null> = {
      name: cell(row, mapping.name), website: cell(row, mapping.website), registry_number: cell(row, mapping.registry_number), note: cell(row, mapping.note),
    };
    const problem = checkCells(values);
    result.push({ line: index + 2, problem, row: problem ? null : { ...values, name: values.name ?? '' } });
  });
  return result;
}

export function chunks<Item>(items: readonly Item[], size = IMPORT_CHUNK): Item[][] {
  const result: Item[][] = [];
  for (let start = 0; start < items.length; start += size) result.push(items.slice(start, start + size));
  return result;
}
