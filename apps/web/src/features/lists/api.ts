// Reads and writes of the lists: watch lists and their companies, YMT's excluded companies and SHEPHA's list.
// Every change goes through a database function that checks it (rules R-WL-*, R-EXC-*); only deleting a whole watch
// list and changing the category of an excluded company are plain writes, which the access rules allow to staff.

import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap } from '@/shared/supabase/index.ts';
import type { Json, Tables } from '@/shared/supabase/index.ts';
import type { ShephaRow, WatchRow } from './importRows.ts';

export type Exclusion = Tables<'exclusions'>;
export type ExclusionKind = 'company' | 'shepha';

export interface WatchListRow {
  id: number;
  name: string;
  source_url: string | null;
  source_note: string | null;
  created_at: string;
  creator: string | null;
  entries: number;
  checked: number;
  found: number;
}

export interface WatchEntry {
  id: number;
  name: string;
  name_key: string;
  website: string | null;
  domain: string | null;
  country: string | null;
  notes: string | null;
  card_data: Record<string, string> | null;
  /** Searches that checked this company, by template id. */
  checks: Record<string, { at: string; session_id: number | null }>;
  created_at: string;
  lead: { id: number; status: string } | null;
}

export interface WatchListDetail extends Omit<WatchListRow, 'entries' | 'checked' | 'found'> {
  entries: WatchEntry[];
}

const countOf = (value: { count: number }[] | null | undefined) => value?.[0]?.count ?? 0;

export function watchListsQuery() {
  return queryOptions({
    queryKey: ['watch_lists', 'list'],
    queryFn: async (): Promise<WatchListRow[]> => {
      const rows = unwrap(await supabase.from('watch_lists')
        .select(`id, name, source_url, source_note, created_at, creator:profiles!watch_lists_created_by_fkey(display_name),
          entries:watch_list_entries!watch_list_entries_watch_list_id_fkey(count),
          checked:watch_list_entries!watch_list_entries_watch_list_id_fkey(count),
          found:watch_list_entries!watch_list_entries_watch_list_id_fkey(count)`)
        .neq('checked.checks', '{}')
        .not('found.lead_id', 'is', null)
        .order('created_at', { ascending: false }));
      return rows.map((row) => ({
        id: row.id, name: row.name, source_url: row.source_url, source_note: row.source_note, created_at: row.created_at,
        creator: row.creator?.display_name ?? null, entries: countOf(row.entries), checked: countOf(row.checked), found: countOf(row.found),
      }));
    },
  });
}

/** Rows per page when reading the companies of a list: the server sends at most 1,000 at a time. */
const PAGE = 1000;

function textRecord(value: Json | null): Record<string, string> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const result: Record<string, string> = {};
  for (const [key, cell] of Object.entries(value)) if (typeof cell === 'string') result[key] = cell;
  return Object.keys(result).length === 0 ? null : result;
}

function checksOf(value: Json): WatchEntry['checks'] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: WatchEntry['checks'] = {};
  for (const [template, check] of Object.entries(value)) {
    if (check === null || typeof check !== 'object' || Array.isArray(check)) continue;
    result[template] = { at: typeof check.at === 'string' ? check.at : '', session_id: typeof check.session_id === 'number' ? check.session_id : null };
  }
  return result;
}

/** One watch list with all its companies; null when there is no such list. */
export function watchListQuery(id: number) {
  return queryOptions({
    queryKey: ['watch_lists', 'detail', id],
    queryFn: async (): Promise<WatchListDetail | null> => {
      type ListRow = Pick<Tables<'watch_lists'>, 'id' | 'name' | 'source_url' | 'source_note' | 'created_at'> & { creator: { display_name: string } | null };
      const list: ListRow | null = unwrap(await supabase.from('watch_lists')
        .select('id, name, source_url, source_note, created_at, creator:profiles!watch_lists_created_by_fkey(display_name)').eq('id', id).maybeSingle());
      if (list === null) return null;
      const entries: WatchEntry[] = [];
      for (let from = 0; ; from += PAGE) {
        const page = unwrap(await supabase.from('watch_list_entries')
          .select('id, name, name_key, website, domain, country, notes, card_data, checks, created_at, lead:leads!watch_list_entries_lead_id_fkey(id, status)')
          .eq('watch_list_id', id).order('id').range(from, from + PAGE - 1));
        entries.push(...page.map((entry) => ({ ...entry, card_data: textRecord(entry.card_data), checks: checksOf(entry.checks) })));
        if (page.length < PAGE) break;
      }
      return { id: list.id, name: list.name, source_url: list.source_url, source_note: list.source_note, created_at: list.created_at,
        creator: list.creator?.display_name ?? null, entries };
    },
  });
}

/** Excluded companies (kind "company") or SHEPHA's list (kind "shepha"), newest first. */
export function exclusionsQuery(kind: ExclusionKind) {
  return queryOptions({
    queryKey: ['exclusions', 'list', kind],
    queryFn: async () => {
      const rows: (Exclusion & { creator: { display_name: string } | null })[] = [];
      for (let from = 0; ; from += PAGE) {
        const page = unwrap(await supabase.from('exclusions').select('*, creator:profiles!exclusions_created_by_fkey(display_name)')
          .eq('kind', kind).order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, from + PAGE - 1));
        rows.push(...page);
        if (page.length < PAGE) break;
      }
      return rows;
    },
  });
}

export interface ImportResult {
  watch_list_id: number;
  added: number;
  skipped: number;
}

function numberIn(value: Json, key: string): number {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && typeof value[key] === 'number' ? value[key] : 0;
}

const rowsJson = (rows: readonly (WatchRow | ShephaRow)[]): Json => rows.map((row) => ({ ...row }));

/** A new watch list with its first rows (at most 5,000). */
export async function importWatchList(name: string, sourceUrl: string | null, sourceNote: string | null, rows: readonly WatchRow[]): Promise<ImportResult> {
  // The generated types say text for these two; the database takes null for "none".
  const result = unwrap(await supabase.rpc('import_watch_list', {
    p_name: name, p_source_url: sourceUrl as string, p_source_note: sourceNote as string, p_rows: rowsJson(rows),
  }));
  return { watch_list_id: numberIn(result, 'watch_list_id'), added: numberIn(result, 'added'), skipped: numberIn(result, 'skipped') };
}

/** More rows for a list; companies already in it are skipped by name or website. */
export async function addWatchListRows(listId: number, rows: readonly WatchRow[]): Promise<{ added: number; skipped: number }> {
  const result = unwrap(await supabase.rpc('add_watch_list_rows', { p_watch_list_id: listId, p_rows: rowsJson(rows) }));
  return { added: numberIn(result, 'added'), skipped: numberIn(result, 'skipped') };
}

export interface SendResult {
  created: { entry_id: number; lead_id: number }[];
  existing: { entry_id: number; lead_id: number }[];
  skipped: { entry_id: number; name: string; reason: string }[];
}

function listIn<Item>(value: Json, key: string, read: (item: { [key: string]: Json | undefined }) => Item | null): Item[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [];
  const list = value[key];
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return [];
    const read_ = read(item);
    return read_ === null ? [] : [read_];
  });
}

const sent = (item: { [key: string]: Json | undefined }) => (typeof item.entry_id === 'number' && typeof item.lead_id === 'number'
  ? { entry_id: item.entry_id, lead_id: item.lead_id } : null);

/** Companies of a list to Review as leads (at most 200 at a time), with an optional template. */
export async function sendEntriesToReview(listId: number, entryIds: readonly number[], templateId: number | null): Promise<SendResult> {
  const result = unwrap(await supabase.rpc('send_watch_list_entries_to_review', {
    p_watch_list_id: listId, p_entry_ids: [...entryIds], ...(templateId === null ? {} : { p_template_id: templateId }),
  }));
  return {
    created: listIn(result, 'created', sent),
    existing: listIn(result, 'existing', sent),
    skipped: listIn(result, 'skipped', (item) => (typeof item.entry_id === 'number'
      ? { entry_id: item.entry_id, name: typeof item.name === 'string' ? item.name : '', reason: typeof item.reason === 'string' ? item.reason : '' } : null)),
  };
}

export async function deleteWatchList(id: number): Promise<void> {
  const { error } = await supabase.from('watch_lists').delete().eq('id', id);
  throwIfError(error);
}

export interface ExcludeInput {
  name: string;
  website: string | null;
  category: string | null;
  reason: string | null;
  companyId?: number | null;
}

/** A company on YMT's excluded list: no search suggests it again. */
export async function excludeCompany(input: ExcludeInput): Promise<Exclusion> {
  return unwrap(await supabase.rpc('exclude_company', {
    p_name: input.name,
    ...(input.website ? { p_website: input.website } : {}),
    ...(input.category ? { p_category: input.category } : {}),
    ...(input.reason ? { p_reason: input.reason } : {}),
    ...(input.companyId ? { p_company_id: input.companyId } : {}),
  }));
}

export async function removeExclusion(id: number): Promise<void> {
  const { error } = await supabase.rpc('remove_exclusion', { p_id: id });
  throwIfError(error);
}

export async function updateExclusionCategory(id: number, category: string | null): Promise<void> {
  const { error } = await supabase.from('exclusions').update({ category }).eq('id', id);
  throwIfError(error);
}

/** SHEPHA's list replaced as a whole by the rows of a file; returns how many are on it now. */
export async function replaceShephaList(rows: readonly ShephaRow[]): Promise<number> {
  return unwrap(await supabase.rpc('replace_shepha_list', { p_rows: rowsJson(rows) }));
}
