// Reading the CRM: companies, leads, drafts, tasks and past search sessions, with filters and paging. An agent may
// read the whole CRM, contact details included (plan decision 4); the access policies decide what a member reads.
// Results are compact: the fields a person would look at, long texts cut.

import { DRAFT_KINDS, DRAFT_STATUSES, LEAD_STAGES, LEAD_STATUSES, SEARCH_SESSION_STATUSES, SECTORS } from '../domain.ts';
import { page, rows } from '../db.ts';
import { InputError, PAGING, flag, id, listOf, object, oneOf, text } from '../schema.ts';
import { bounds, defineTool, filterText, paged } from '../tool.ts';

interface Paging { limit: number; offset: number }

const cut = (value: string | null | undefined, max: number): string | null => {
  if (value === null || value === undefined) return null;
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
};

// ---------------------------------------------------------------- companies

const COMPANY_LIST = 'id, name, kind, website, country, industry, sector, subsector, is_client, origin, employees_min, employees_max, revenue_usd_min, revenue_usd_max';

export const searchCompanies = defineTool<Paging & { query?: string; country?: string; sector?: string; is_client?: boolean }>({
  name: 'search_companies',
  title: 'Search companies',
  description: 'Companies in the CRM by name or website, country, sector or client status, newest first when no query is given.',
  readOnly: true,
  inputSchema: object({
    query: text('Part of the name, another name or the website.', { maxLength: 200 }),
    country: text('HQ country, e.g. Israel.', { maxLength: 80 }),
    sector: oneOf(SECTORS, 'Sector.'),
    is_client: flag('Only clients (true) or only non-clients (false).'),
    ...PAGING,
  }),
  async run(args, { db }) {
    let query = db.from('companies').select(COMPANY_LIST, { count: 'exact' });
    if (args.query) {
      const q = filterText(args.query);
      if (q === '') throw new InputError('query has no letters or digits');
      query = query.or(`name.ilike.*${q}*,website.ilike.*${q}*,other_names.cs.{"${q}"}`);
    }
    if (args.country) query = query.ilike('country', filterText(args.country));
    if (args.sector) query = query.eq('sector', args.sector);
    if (args.is_client !== undefined) query = query.eq('is_client', args.is_client);
    const result = await page(query.order(args.query ? 'name' : 'id', { ascending: Boolean(args.query) }).range(...bounds(args)));
    return paged(result.rows, result.total, args);
  },
});

export const getCompany = defineTool<{ company_id: number }>({
  name: 'get_company',
  title: 'Get a company',
  description: 'One company with its details, people (confirmed and suggested, with e-mail, phone and LinkedIn), leads, open tasks, '
    + 'recent timeline and whether it is excluded.',
  readOnly: true,
  inputSchema: object({ company_id: id('The company\'s id.') }, ['company_id']),
  async run({ company_id }, { db }) {
    const company = await rows<Record<string, unknown> | null>(db.from('companies').select(
      'id, name, kind, other_names, website, country, industry, sector, subsector, description, is_client, origin, israel_connection, export_proof, '
      + 'employees_min, employees_max, revenue_usd_min, revenue_usd_max, registry_number, ownership, parent_company, markets, brief, general_email, '
      + 'general_phone, linkedin_page_url, contact_page_url, notes, outreach_owner_id, via_agent, created_at').eq('id', company_id).maybeSingle());
    if (!company) throw new InputError(`Company ${company_id} was not found.`);
    const [contacts, leads, tasks, activities, exclusion] = await Promise.all([
      rows(db.from('contacts').select('id, full_name, job_title, department, status, email, phone, linkedin_url, preferred_language, opted_out_at, verified, lead_id, via_agent')
        .eq('company_id', company_id).order('id')),
      rows(db.from('leads').select('id, status, stage, need_type, target_country, business_need, owner_id, created_at').eq('company_id', company_id)
        .order('created_at', { ascending: false })),
      rows(db.from('tasks').select('id, description, due_date, assignee_id, lead_id').eq('company_id', company_id).eq('done', false).order('due_date')),
      rows<{ id: number; occurred_at: string; channel: string; direction: string; summary: string; lead_id: number | null; via_agent: boolean }[]>(
        db.from('activities').select('id, occurred_at, channel, direction, summary, lead_id, via_agent').eq('company_id', company_id)
          .order('occurred_at', { ascending: false }).limit(15)),
      rows<{ reason: string | null } | null>(db.from('exclusions').select('reason').eq('kind', 'company').eq('company_id', company_id).maybeSingle()),
    ]);
    return {
      company, contacts, leads, open_tasks: tasks,
      timeline: activities.map((a) => ({ ...a, summary: cut(a.summary, 300) })),
      excluded: exclusion ? { reason: exclusion.reason } : false,
    };
  },
});

// ---------------------------------------------------------------- leads

const LEAD_LIST = 'id, status, stage, need_type, target_country, business_need, verdict, trigger_kind, evidence_date, evidence_check, owner_id, '
  + 'flags, origin, search_session_id, created_at, company:companies(id, name), template:search_templates(code)';

export const listLeads = defineTool<Paging & { status?: string[]; stage?: string; mine?: boolean; search_template_id?: number; company_id?: number; search_session_id?: number }>({
  name: 'list_leads',
  title: 'List leads',
  description: 'Leads by status (needs_review … open, won, lost), stage, owner, template, company or session, newest first.',
  readOnly: true,
  inputSchema: object({
    status: listOf(oneOf(LEAD_STATUSES, 'A status.'), 'Only these statuses.', { maxItems: LEAD_STATUSES.length }),
    stage: oneOf(LEAD_STAGES, 'Only leads at this stage.'),
    mine: flag('Only leads the person you work for owns.'),
    search_template_id: id('Only leads of this search template.'),
    company_id: id('Only leads of this company.'),
    search_session_id: id('Only leads of this search session.'),
    ...PAGING,
  }),
  async run(args, { db, caller }) {
    let query = db.from('leads').select(LEAD_LIST, { count: 'exact' });
    if (args.status?.length) query = query.in('status', args.status);
    if (args.stage) query = query.eq('stage', args.stage);
    if (args.mine) query = query.eq('owner_id', caller.userId);
    if (args.search_template_id) query = query.eq('search_template_id', args.search_template_id);
    if (args.company_id) query = query.eq('company_id', args.company_id);
    if (args.search_session_id) query = query.eq('search_session_id', args.search_session_id);
    const result = await page<Record<string, unknown> & { business_need: string }>(query.order('created_at', { ascending: false }).range(...bounds(args)));
    return paged(result.rows.map((lead) => ({ ...lead, business_need: cut(lead.business_need, 200) })), result.total, args);
  },
});

export const getLead = defineTool<{ lead_id: number }>({
  name: 'get_lead',
  title: 'Get a lead',
  description: 'One lead with its evidence, classification, status and stage, and its drafts, suggested people, tasks and timeline.',
  readOnly: true,
  inputSchema: object({ lead_id: id('The lead\'s id.') }, ['lead_id']),
  async run({ lead_id }, { db }) {
    const lead = await rows<Record<string, unknown> & { company_id: number } | null>(db.from('leads')
      .select('*, company:companies(id, name, website, country), template:search_templates(code, name), source:evidence_sources(url, title, published_on)')
      .eq('id', lead_id).maybeSingle());
    if (!lead) throw new InputError(`Lead ${lead_id} was not found.`);
    const [drafts, people, tasks, activities] = await Promise.all([
      rows(db.from('drafts').select('id, kind, channel, status, language, subject, contact_id, created_at, via_agent').eq('lead_id', lead_id).order('created_at')),
      rows(db.from('contacts').select('id, full_name, job_title, status, email, linkedin_url, via_agent').eq('lead_id', lead_id).order('id')),
      rows(db.from('tasks').select('id, description, due_date, done, assignee_id').eq('lead_id', lead_id).order('id')),
      rows<{ occurred_at: string; channel: string; summary: string; via_agent: boolean }[]>(db.from('activities')
        .select('occurred_at, channel, summary, via_agent').eq('lead_id', lead_id).order('occurred_at', { ascending: false }).limit(15)),
    ]);
    return { lead, drafts, people, tasks, timeline: activities.map((a) => ({ ...a, summary: cut(a.summary, 300) })) };
  },
});

// ---------------------------------------------------------------- drafts, tasks, sessions

export const listDrafts = defineTool<Paging & { status?: string; kind?: string; lead_id?: number; mine?: boolean }>({
  name: 'list_drafts',
  title: 'List drafts',
  description: 'Drafted messages and their status (pending, approved, rejected, sent). Nothing is sent by the CRM: a person approves and sends.',
  readOnly: true,
  inputSchema: object({
    status: oneOf(DRAFT_STATUSES, 'Only this status.'),
    kind: oneOf(DRAFT_KINDS, 'Only this kind.'),
    lead_id: id('Only drafts of this lead.'),
    mine: flag('Only drafts written by the person you work for (or by you, their agent).'),
    ...PAGING,
  }),
  async run(args, { db, caller }) {
    let query = db.from('drafts').select('id, kind, channel, status, language, subject, content, lead_id, contact_id, company_id, created_at, via_agent, review_note',
      { count: 'exact' });
    if (args.status) query = query.eq('status', args.status);
    if (args.kind) query = query.eq('kind', args.kind);
    if (args.lead_id) query = query.eq('lead_id', args.lead_id);
    if (args.mine) query = query.eq('created_by', caller.userId);
    const result = await page<Record<string, unknown> & { content: string }>(query.order('created_at', { ascending: false }).range(...bounds(args)));
    return paged(result.rows.map((draft) => ({ ...draft, content: cut(draft.content, 400) })), result.total, args);
  },
});

export const listTasks = defineTool<Paging & { mine: boolean; include_done: boolean; lead_id?: number; company_id?: number }>({
  name: 'list_tasks',
  title: 'List tasks',
  description: 'Tasks, by default the open ones of the person you work for, soonest due first.',
  readOnly: true,
  inputSchema: object({
    mine: { ...flag('Only tasks assigned to the person you work for (default true).'), default: true },
    include_done: { ...flag('Include done tasks (default false).'), default: false },
    lead_id: id('Only tasks of this lead.'),
    company_id: id('Only tasks of this company.'),
    ...PAGING,
  }),
  async run(args, { db, caller }) {
    let query = db.from('tasks').select('id, description, due_date, done, is_client_commitment, lead_id, company_id, via_agent, assignee:profiles(display_name)',
      { count: 'exact' });
    if (args.mine) query = query.eq('assignee_id', caller.userId);
    if (!args.include_done) query = query.eq('done', false);
    if (args.lead_id) query = query.eq('lead_id', args.lead_id);
    if (args.company_id) query = query.eq('company_id', args.company_id);
    const result = await page(query.order('due_date', { ascending: true, nullsFirst: false }).range(...bounds(args)));
    return paged(result.rows, result.total, args);
  },
});

interface SessionListRow {
  id: number; status: string; batch_size: number; companies_checked: number; candidates_found: number; cards_created: number; duplicates: number;
  filtered: number; summary: string | null; error: string | null; via_agent: boolean; created_at: string; finished_at: string | null;
  requested_by: string | null; skipped: { reason: string }[]; template: { code: string } | null;
}

export const listSearchSessions = defineTool<Paging & { search_template_id?: number; status?: string; mine?: boolean }>({
  name: 'list_search_sessions',
  title: 'List search sessions',
  description: 'Past and open search sessions with their counts, skip reasons and whole summary (what worked, dead ends, unfinished companies), newest first.',
  readOnly: true,
  inputSchema: object({
    search_template_id: id('Only sessions of this template.'),
    status: oneOf(SEARCH_SESSION_STATUSES, 'Only this status.'),
    mine: flag('Only sessions of the person you work for.'),
    ...PAGING,
  }),
  async run(args, { db, caller }) {
    let query = db.from('search_sessions').select('id, status, batch_size, companies_checked, candidates_found, cards_created, duplicates, filtered, '
      + 'summary, error, via_agent, created_at, finished_at, requested_by, skipped, template:search_templates(code)', { count: 'exact' });
    if (args.search_template_id) query = query.eq('search_template_id', args.search_template_id);
    if (args.status) query = query.eq('status', args.status);
    if (args.mine) query = query.eq('requested_by', caller.userId);
    const result = await page<SessionListRow>(query.order('created_at', { ascending: false }).range(...bounds(args)));
    return paged(result.rows.map(({ skipped, template, cards_created, summary, ...session }) => ({
      ...session, template: template?.code ?? null, leads_created: cards_created, summary,
      skip_reasons: skipped.reduce<Record<string, number>>((counts, entry) => ({ ...counts, [entry.reason]: (counts[entry.reason] ?? 0) + 1 }), {}),
    })), result.total, args);
  },
});

export const READ_TOOLS = [searchCompanies, getCompany, getLead, listLeads, listDrafts, listTasks, listSearchSessions];
