// Every read and write of search templates: the list, one template with its versions, its search sessions and the
// leads one session found. Writes go through the database functions save_search_template and
// set_search_template_status (migration 10), which check the criteria and keep every version.
// Search sessions are opened and closed by a person's agent (step 4); these screens only read them.

import { queryOptions } from '@tanstack/react-query';
import type { DEAL_MODELS } from '@ymt/domain';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap } from '@/shared/supabase/index.ts';
import type { Json, Tables } from '@/shared/supabase/index.ts';
import { criteriaOf, type Criteria } from './criteria.ts';

export type SearchTemplate = Tables<'search_templates'>;
export type TemplateStatus = 'active' | 'paused';
export type DealModelValue = (typeof DEAL_MODELS)[number];
type PersonName = Pick<Tables<'profiles'>, 'id' | 'display_name'>;

/** One skipped company of a session (`search_sessions.skipped`). */
export interface SkippedCompany {
  company_name: string;
  website: string | null;
  reason: string;
  detail: string | null;
  source_url: string | null;
  at: string | null;
  via_agent: boolean;
}

/** The list row of a template: its current version and its latest session. */
export interface TemplateListRow {
  id: number;
  code: string;
  name: string;
  status: string;
  owner: PersonName | null;
  version: number | null;
  version_at: string | null;
  last_session: { created_at: string; cards_created: number; skipped: number; status: string } | null;
}

/** One version: its criteria, why it was made, who made it and when. */
export interface TemplateVersion {
  id: number;
  version: number;
  change_note: string;
  created_at: string;
  creator: string | null;
  criteria: Criteria;
}

export type TemplateDetail = SearchTemplate & {
  owner: PersonName | null;
  /** Newest first. */
  versions: TemplateVersion[];
};

export interface TemplateSession {
  id: number;
  status: string;
  created_at: string;
  finished_at: string | null;
  batch_size: number;
  companies_checked: number;
  candidates_found: number;
  cards_created: number;
  duplicates: number;
  filtered: number;
  summary: string | null;
  error: string | null;
  via_agent: boolean;
  lead_id: number | null;
  requester: string | null;
  version: number | null;
  watch_list: { id: number; name: string } | null;
  skipped: SkippedCompany[];
}

export interface SessionLead {
  id: number;
  status: string;
  business_need: string;
  company: { id: number; name: string } | null;
}

/** What a template's settings may change. Code never changes; criteria go into a new version. */
export interface TemplateSettings {
  name?: string;
  owner_id?: string | null;
  default_batch?: number;
  freshness_days?: number;
  default_deal_model?: DealModelValue | null;
}

export interface NewTemplate {
  code: string;
  name: string;
  owner_id: string | null;
  default_batch: number;
  freshness_days: number;
  default_deal_model: DealModelValue | null;
}

const isObject = (value: Json | undefined): value is { [key: string]: Json | undefined } => (
  typeof value === 'object' && value !== null && !Array.isArray(value));
const textOrNull = (value: Json | undefined): string | null => (typeof value === 'string' && value !== '' ? value : null);

/** The skipped companies stored on a session; an entry without a name or a reason is left out. */
export function skippedOf(value: Json): SkippedCompany[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isObject(item) || typeof item.company_name !== 'string' || typeof item.reason !== 'string') return [];
    return [{
      company_name: item.company_name, reason: item.reason, website: textOrNull(item.website), detail: textOrNull(item.detail),
      source_url: textOrNull(item.source_url), at: textOrNull(item.at), via_agent: item.via_agent === true,
    }];
  });
}

const LIST_COLUMNS = `id, code, name, status,
  owner:profiles!search_templates_owner_id_fkey(id, display_name),
  current:search_template_versions!search_templates_current_version_fk(version, created_at),
  sessions:search_sessions(created_at, cards_created, skipped, status)`;

/** Every template by code, with its current version and its latest session. */
export function templatesListQuery() {
  return queryOptions({
    queryKey: ['search_templates', 'list'],
    queryFn: async (): Promise<TemplateListRow[]> => {
      const rows = unwrap(await supabase.from('search_templates').select(LIST_COLUMNS)
        .order('created_at', { referencedTable: 'sessions', ascending: false })
        .limit(1, { referencedTable: 'sessions' })
        .order('code'));
      return rows.map((row) => {
        const [last] = row.sessions;
        return {
          id: row.id,
          code: row.code,
          name: row.name,
          status: row.status,
          owner: row.owner,
          version: row.current?.version ?? null,
          version_at: row.current?.created_at ?? null,
          last_session: last ? { created_at: last.created_at, cards_created: last.cards_created, skipped: skippedOf(last.skipped).length, status: last.status } : null,
        };
      });
    },
  });
}

const DETAIL_COLUMNS = `*, owner:profiles!search_templates_owner_id_fkey(id, display_name),
  versions:search_template_versions!search_template_versions_search_template_id_fkey(id, version, change_note, created_at, target_countries,
    need_types, extra_needs, accept_rule, false_positives, employees_min, employees_max, revenue_min_usd, revenue_max_usd, revenue_floor_usd, sectors,
    extra_sectors, search_terms, exclusions, proposed_service, service_codes, instructions,
    creator:profiles!search_template_versions_created_by_fkey(display_name))`;

type VersionRow = Pick<Tables<'search_template_versions'>, 'id' | 'version' | 'change_note' | 'created_at' | 'target_countries' | 'need_types'
  | 'extra_needs' | 'accept_rule' | 'false_positives' | 'employees_min' | 'employees_max' | 'revenue_min_usd' | 'revenue_max_usd' | 'revenue_floor_usd'
  | 'sectors' | 'extra_sectors' | 'search_terms' | 'exclusions' | 'proposed_service' | 'service_codes' | 'instructions'> & {
  creator: Pick<Tables<'profiles'>, 'display_name'> | null;
};
type DetailRow = SearchTemplate & { owner: PersonName | null; versions: VersionRow[] };

/** One template with every version, newest first; null when there is no such template. */
export function templateDetailQuery(id: number) {
  return queryOptions({
    queryKey: ['search_templates', 'detail', id],
    queryFn: async (): Promise<TemplateDetail | null> => {
      const row: DetailRow | null = unwrap(await supabase.from('search_templates').select(DETAIL_COLUMNS).eq('id', id)
        .order('version', { referencedTable: 'versions', ascending: false }).maybeSingle());
      if (row === null) return null;
      const { versions, ...template } = row;
      return {
        ...template,
        versions: versions.map((version) => ({
          id: version.id, version: version.version, change_note: version.change_note, created_at: version.created_at,
          creator: version.creator?.display_name ?? null, criteria: criteriaOf(version),
        })),
      };
    },
  });
}

export const SESSIONS_SHOWN = 30;
const SESSION_COLUMNS = `id, status, created_at, finished_at, batch_size, companies_checked, candidates_found, cards_created, duplicates, filtered,
  summary, error, via_agent, lead_id, skipped,
  requester:profiles!search_sessions_requested_by_fkey(display_name),
  version:search_template_versions!search_sessions_search_template_version_id_fkey(version),
  watch_list:watch_lists(id, name)`;

/** The latest 30 search sessions of a template, newest first. */
export function templateSessionsQuery(templateId: number) {
  return queryOptions({
    queryKey: ['search_sessions', 'template', templateId],
    queryFn: async (): Promise<TemplateSession[]> => {
      const rows = unwrap(await supabase.from('search_sessions').select(SESSION_COLUMNS).eq('search_template_id', templateId)
        .order('created_at', { ascending: false }).limit(SESSIONS_SHOWN));
      return rows.map(({ requester, version, skipped, ...session }) => ({
        ...session, requester: requester?.display_name ?? null, version: version?.version ?? null, skipped: skippedOf(skipped),
      }));
    },
  });
}

/** The leads one session found. */
export function sessionLeadsQuery(sessionId: number) {
  return queryOptions({
    queryKey: ['leads', 'session', sessionId],
    queryFn: async (): Promise<SessionLead[]> => unwrap(await supabase.from('leads')
      .select('id, status, business_need, company:companies(id, name)').eq('search_session_id', sessionId).order('id')),
  });
}

/** The criteria as the database function reads them (jsonb). */
function criteriaPayload(criteria: Criteria): Json {
  return { ...criteria };
}

/** Makes a template with version 1 ("Initial version"). It starts paused unless it has an owner and is asked to run. */
export async function createTemplate(template: NewTemplate, criteria: Criteria): Promise<SearchTemplate> {
  // The generated type marks the id as required: a new template is the one call that sends null.
  const newTemplate = null as unknown as number;
  return unwrap(await supabase.rpc('save_search_template', {
    p_template_id: newTemplate,
    p_template: { ...template, code: template.code.trim().toUpperCase(), name: template.name.trim() },
    p_criteria: criteriaPayload(criteria),
  }));
}

/** Changes the settings of a template; only the keys given are changed. */
export async function updateTemplateSettings(id: number, changes: TemplateSettings): Promise<SearchTemplate> {
  return unwrap(await supabase.rpc('save_search_template', { p_template_id: id, p_template: { ...changes } }));
}

/** Saves the criteria as a new version (last + 1) with its change note, and makes it current. */
export async function saveCriteriaVersion(id: number, criteria: Criteria, changeNote: string): Promise<SearchTemplate> {
  return unwrap(await supabase.rpc('save_search_template', {
    p_template_id: id, p_template: {}, p_criteria: criteriaPayload(criteria), p_change_note: changeNote.trim(),
  }));
}

/** Active or paused. An active template needs an owner and criteria (the database checks both). */
export async function setTemplateStatus(id: number, status: TemplateStatus): Promise<SearchTemplate> {
  return unwrap(await supabase.rpc('set_search_template_status', { p_template_id: id, p_status: status }));
}
