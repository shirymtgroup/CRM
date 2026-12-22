// Reads the old app's SQLite file and returns SQL that fills the new schema (new names, real types).
// Pure mapping: no network, no writes. Old ids are kept so links between rows stay as they were.
// The mappings are those of supabase/migrations/20261209000008_simplify.sql (docs/SCHEMA_SIMPLIFICATION.md):
// a research card and its deal become one lead, the three exclusion lists one table, suggested people contacts with a
// status, and small side tables columns.
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

type Row = Record<string, unknown>;
type Value = string | number | boolean | null;

export interface ImportOptions {
  /** Old username -> the e-mail that person will sign in with (their place on the allow-list). */
  emails: Record<string, string>;
}

export interface ImportResult {
  sql: string;
  /** Rows written per new table. */
  counts: Record<string, number>;
  /** Old tables that are not copied, with their row counts (postponed or dropped features). */
  leftOut: Record<string, number>;
}

/** Settings that still mean something without the built-in AI, share links and the old view switch. */
const KEPT_SETTINGS = ['company_name', 'stale_days', 'max_followups', 'followup_after_days', 'target_new_leads_monthly',
  'target_meetings_monthly', 'target_revenue_yearly_usd', 'outreach_cleared_countries', 'outreach_optout_he', 'outreach_optout_en'];

/** Old tables with no place in the new schema (docs/COMING_SOON.md or dropped). Reported, never silently lost. */
const LEFT_OUT = ['sessions', 'triggers', 'documents', 'signatures', 'share_links', 'resources', 'google_accounts',
  'oauth_states', 'calibration_examples', 'calibrations', 'contact_searches', 'ai_usage', 'replies',
  'approved_answers', 'discovery_questions', 'discovery_requests', 'criteria_options', 'data_source_keys',
  // The three stages are a fixed list now; the workflows' names go (docs/SCHEMA_SIMPLIFICATION.md, "What is dropped").
  'workflows'];

const SESSION_STATUS: Record<string, string> = { done: 'finished', failed: 'failed' };
const SKIP_REASON: Record<string, string> = { ymt_blocked: 'excluded' };
/** Six old deal stages -> three lead stages. */
const STAGE: Record<string, string> = {
  research: 'approach', outreach: 'approach', call: 'meeting', meeting: 'meeting', proposal: 'quote', contract: 'quote',
};

const literal = (value: Value): string => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  return `'${value.replaceAll("'", "''")}'`;
};

const bool = (value: unknown): boolean | null => (value === null || value === undefined ? null : Number(value) === 1);
const text = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const json = (value: unknown): string => JSON.stringify(value);
const nameOf = (value: unknown): string => String(value ?? '').trim().toLowerCase();
/** A time inside jsonb, written as the migration writes it: UTC "YYYY-MM-DDTHH:MM:SS.sssZ". Old times without a zone are UTC. */
const isoTime = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  const date = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(raw) || !raw.includes(':') ? raw : `${raw.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? raw : date.toISOString();
};

export function buildImport(sqlitePath: string, options: ImportOptions): ImportResult {
  const old = new DatabaseSync(sqlitePath, { readOnly: true });
  const all = (table: string, where = ''): Row[] => old.prepare(`select * from ${table} ${where} order by 1`).all() as Row[];
  const countOf = (table: string, where = '') => Number((old.prepare(`select count(*) as n from ${table} ${where}`).get() as Row).n);
  const statements: string[] = [];
  const counts: Record<string, number> = {};
  const identityTables: string[] = [];

  // People: every old user gets a profile; the e-mail decides who may sign in.
  const profileIds = new Map<number, string>();
  const profilesByName = new Map<string, string[]>();
  const profiles = all('users').map((user) => {
    const email = options.emails[String(user.username)];
    if (!email) throw new Error(`No e-mail given for the old user "${user.username}". Pass --email ${user.username}=<address>.`);
    const id = randomUUID();
    profileIds.set(Number(user.id), id);
    profilesByName.set(nameOf(user.display_name), [...(profilesByName.get(nameOf(user.display_name)) ?? []), id]);
    return { id, email: email.toLowerCase(), display_name: text(user.display_name), created_at: text(user.created_at) };
  });
  const who = (value: unknown): string | null => (value === null || value === undefined ? null : profileIds.get(Number(value)) ?? null);

  const write = (table: string, rows: Record<string, Value>[], identity = true, onConflict = '') => {
    counts[table] = rows.length;
    if (identity) identityTables.push(table);
    const [first] = rows;
    if (first === undefined) return;
    const columns = Object.keys(first);
    for (let start = 0; start < rows.length; start += 100) {
      const tuples = rows.slice(start, start + 100).map((row) => `(${columns.map((column) => literal(row[column] ?? null)).join(', ')})`);
      statements.push(`insert into public.${table} (${columns.join(', ')}) values\n${tuples.join(',\n')}${onConflict};`);
    }
  };
  const nextId = (rows: Row[]) => rows.reduce((max, row) => Math.max(max, Number(row.id)), 0) + 1;

  write('profiles', profiles, false);
  write('settings', all('settings').filter((row) => KEPT_SETTINGS.includes(String(row.key)))
    .map((row) => ({ key: text(row.key), value: text(row.value) })), false,
    // The outreach migration writes the default settings; the old values replace them.
    '\non conflict (key) do update set value = excluded.value');

  write('offerings', all('services').map((row) => ({
    code: text(row.code), line: text(row.line), name_en: text(row.name_en), name_he: text(row.name_he),
    status: text(row.status), sort: num(row.sort), updated_at: text(row.updated_at),
  })), false);

  // ---------------------------------------------------------------- companies, with their other names and markets

  const sourceUrls = new Map(all('sources').map((row) => [Number(row.id), text(row.url)]));
  const aliases = new Map<number, string[]>();
  for (const row of all('company_aliases')) {
    aliases.set(Number(row.company_id), [...(aliases.get(Number(row.company_id)) ?? []), String(row.name)]);
  }
  const markets = new Map<number, Record<string, unknown>>();
  for (const row of all('company_markets')) {
    const company = markets.get(Number(row.company_id)) ?? {};
    company[String(row.market)] = {
      status: text(row.status), fit: text(row.fit), note: text(row.note),
      source_url: row.source_id === null ? null : sourceUrls.get(Number(row.source_id)) ?? null, checked_at: isoTime(row.checked_at),
    };
    markets.set(Number(row.company_id), company);
  }
  /** A single figure is min = max; outside an existing range it is kept in the notes (as the migration does). */
  const outside = (single: unknown, min: unknown, max: unknown) => single !== null && (min !== null || max !== null)
    && (Number(single) < Number(min ?? single) || Number(single) > Number(max ?? single));

  write('companies', all('companies').map((row) => {
    const noRange = (min: unknown, max: unknown) => min === null && max === null;
    const hq = text(row.hq_country)?.trim() || null;
    const notes = [text(row.notes),
      outside(row.employee_count, row.employees_min, row.employees_max) ? `Employees (single figure before 2026-12-10): ${row.employee_count}` : null,
      outside(row.annual_revenue_usd, row.revenue_usd_min, row.revenue_usd_max) ? `Annual revenue USD (single figure before 2026-12-10): ${row.annual_revenue_usd}` : null,
      hq !== null && hq !== row.country ? `Country before 2026-12-10 (the HQ country "${hq}" is kept): ${row.country}` : null,
    ].filter((line) => line !== null).join('\n');
    const employees = noRange(row.employees_min, row.employees_max);
    const revenue = noRange(row.revenue_usd_min, row.revenue_usd_max);
    return {
      id: num(row.id), name: text(row.name), industry: text(row.industry), country: hq ?? text(row.country), website: text(row.website),
      general_email: text(row.general_email), general_phone: text(row.general_phone), linkedin_page_url: text(row.linkedin_page_url),
      contact_page_url: text(row.contact_page_url), routes_source_url: text(row.routes_source_url), is_client: bool(row.is_client),
      notes: notes === '' ? null : notes, origin: text(row.origin), parent_company: text(row.parent_company), business_unit: text(row.business_unit),
      israel_connection: text(row.israel_connection), incorporation_country: text(row.incorporation_country),
      model_primary: text(row.model_primary), model_secondary: text(row.model_secondary), sector: text(row.sector), subsector: text(row.subsector),
      customer_types: text(row.customer_types), customer_markets: text(row.customer_markets),
      employees_min: num(employees ? row.employee_count : row.employees_min), employees_max: num(employees ? row.employee_count : row.employees_max),
      employees_as_of: text(row.employees_as_of),
      revenue_usd_min: num(revenue ? row.annual_revenue_usd : row.revenue_usd_min), revenue_usd_max: num(revenue ? row.annual_revenue_usd : row.revenue_usd_max),
      revenue_fiscal_year: num(row.revenue_fiscal_year), revenue_basis: text(row.revenue_basis), revenue_original: text(row.revenue_original),
      ownership: text(row.ownership), export_proof: text(row.export_proof), registry_number: text(row.registry_number), description: text(row.description),
      outreach_owner_id: who(row.outreach_owner_id),
      other_names: `{${(aliases.get(Number(row.id)) ?? []).map((name) => `"${name.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`).join(',')}}`,
      markets: json(markets.get(Number(row.id)) ?? {}),
      created_at: text(row.created_at), updated_at: text(row.updated_at),
    };
  }));

  write('watch_lists', all('watch_lists').map((row) => ({
    id: num(row.id), name: text(row.name), source_url: text(row.source_url), source_note: text(row.source_note),
    created_by: who(row.created_by), created_at: text(row.created_at),
  })));

  // Templates first without their current version (the two tables point at each other); set after the versions exist.
  const templates = all('mandates');
  const templateModel = new Map(templates.map((row) => [Number(row.id), text(row.default_deal_model)]));
  write('search_templates', templates.map((row) => ({
    id: num(row.id), code: text(row.code), name: text(row.name), owner_id: who(row.owner_id), status: text(row.status),
    default_batch: Math.max(10, Number(row.default_batch)), // the old app raised smaller sizes to 10 at start-up
    freshness_days: num(row.freshness_days), default_deal_model: text(row.default_deal_model), created_at: text(row.created_at),
  })));

  write('search_template_versions', all('mandate_versions').map((row) => ({
    id: num(row.id), search_template_id: num(row.mandate_id), version: num(row.version), target_countries: text(row.target_countries),
    need_types: text(row.need_types), accept_rule: text(row.accept_rule), false_positives: text(row.false_positives),
    employees_min: num(row.employees_min), employees_max: num(row.employees_max), revenue_min_usd: num(row.revenue_min_usd),
    revenue_max_usd: num(row.revenue_max_usd), sectors: text(row.sectors), search_terms: text(row.search_terms),
    exclusions: text(row.exclusions), proposed_service: text(row.proposed_service), revenue_floor_usd: num(row.revenue_floor_usd),
    service_codes: text(row.service_codes), extra_needs: text(row.extra_needs), extra_sectors: text(row.extra_sectors),
    instructions: text(row.instructions), change_note: text(row.change_note), created_by: who(row.created_by), created_at: text(row.created_at),
  })));
  for (const row of templates) {
    if (row.current_version_id !== null) {
      statements.push(`update public.search_templates set current_version_id = ${num(row.current_version_id)} where id = ${num(row.id)};`);
    }
  }

  write('evidence_sources', all('sources').map((row) => ({
    id: num(row.id), url: text(row.url), title: text(row.title), published_on: text(row.published_on), kind: text(row.kind),
    retrieved_at: text(row.retrieved_at),
  })));

  // Sessions first without the lead they re-checked; set after the leads exist. Companies a run left out are a list on it.
  const skipped = new Map<number, unknown[]>();
  for (const row of all('run_drops')) {
    skipped.set(Number(row.run_id), [...(skipped.get(Number(row.run_id)) ?? []), {
      company_name: text(row.company_name), website: text(row.website), reason: SKIP_REASON[String(row.reason)] ?? text(row.reason),
      detail: text(row.detail), source_url: text(row.source_url), at: isoTime(row.created_at), via_agent: false,
    }]);
  }
  const sessions = all('research_runs');
  write('search_sessions', sessions.map((row) => {
    const status = SESSION_STATUS[String(row.status)];
    return {
      id: num(row.id), search_template_id: num(row.mandate_id), search_template_version_id: num(row.mandate_version_id),
      requested_by: who(row.requested_by), batch_size: num(row.batch_size), watch_list_id: num(row.watch_list_id),
      status: status ?? 'failed', companies_checked: num(row.companies_checked), candidates_found: num(row.candidates_found),
      cards_created: num(row.cards_created), duplicates: num(row.duplicates), filtered: num(row.filtered),
      error: status ? text(row.error) : `Not finished in the old app (status: ${row.status}).`,
      skipped: json(skipped.get(Number(row.id)) ?? []),
      started_at: text(row.started_at), finished_at: text(row.finished_at), created_at: text(row.created_at),
    };
  }));

  // ---------------------------------------------------------------- leads: a card and its deal are one record

  const cards = all('opportunities');
  const deals = all('deals');
  const dealOfCard = new Map(deals.filter((deal) => deal.opportunity_id !== null).map((deal) => [Number(deal.opportunity_id), deal]));
  const leadOfDeal = new Map<number, number>();
  let nextLead = nextId(cards);
  for (const deal of deals) leadOfDeal.set(Number(deal.id), deal.opportunity_id === null ? nextLead++ : Number(deal.opportunity_id));
  const stageOf = (deal: Row) => {
    const stage = STAGE[String(deal.stage)];
    if (!stage) throw new Error(`Deal ${deal.id} has a stage the new model does not know: "${deal.stage}".`);
    return stage;
  };
  const dealColumns = (deal: Row | undefined) => ({
    expected_value_usd: num(deal?.expected_value_usd ?? 0), actual_revenue_usd: num(deal?.actual_revenue_usd ?? 0),
    closed_at: text(deal?.closed_at), close_reason: text(deal?.close_reason), close_note: text(deal?.close_note),
  });

  const leads: Record<string, Value>[] = cards.map((row) => {
    const deal = dealOfCard.get(Number(row.id));
    const accepted = row.status === 'accepted';
    const started = text(row.decided_at) ?? text(row.created_at);
    return {
      id: num(row.id), company_id: num(row.company_id), origin: 'research',
      status: accepted ? text(deal?.status ?? 'open') : row.status === 'draft' ? 'needs_review' : text(row.status),
      stage: deal ? stageOf(deal) : accepted ? 'approach' : null,
      owner_id: deal ? who(deal.owner_id) ?? who(row.owner_id) : who(row.owner_id),
      search_template_id: num(row.mandate_id), search_template_version_id: num(row.mandate_version_id), search_session_id: num(row.run_id),
      relationship_role: text(row.relationship_role), target_country: text(row.target_country), need_type: text(row.need_type),
      business_need: text(row.business_need), evidence_source_id: num(row.evidence_source_id), evidence_date: text(row.evidence_date),
      evidence_quote: text(row.evidence_quote), verdict: text(row.verdict), trigger_kind: text(row.trigger_kind),
      trigger_strength: text(row.trigger_strength), trigger_live: bool(row.trigger_live), trigger_checked_at: text(row.trigger_checked_at),
      subsector_fit: text(row.subsector_fit), service_code: text(row.service_code), originator: text(row.originator),
      defer_until: text(row.defer_until), verdict_reason: text(row.verdict_reason), reason_to_act: text(row.reason_to_act),
      proposed_service: text(row.proposed_service), unknowns: text(row.unknowns), flags: text(row.flags),
      decision_reason: text(row.decision_reason), decision_note: text(row.decision_note), decided_by: who(row.decided_by),
      decided_at: text(row.decided_at), opened_at: text(row.opened_at), review_seconds: num(row.review_seconds),
      deal_model: deal ? text(deal.deal_model) : accepted ? templateModel.get(Number(row.mandate_id)) ?? 'retainer' : null,
      stage_changed_at: deal ? text(deal.stage_changed_at) : accepted ? started : null,
      last_activity_at: deal ? text(deal.last_activity_at) : accepted ? started : null,
      ...dealColumns(deal),
      created_at: text(row.created_at),
    };
  });
  // A deal without a card (none in the real data) becomes a lead made by hand, titled by the deal's title.
  for (const deal of deals.filter((row) => row.opportunity_id === null)) {
    leads.push({
      ...Object.fromEntries(Object.keys(leads[0] ?? {}).map((key) => [key, null])),
      id: leadOfDeal.get(Number(deal.id)) ?? null, company_id: num(deal.company_id), origin: 'manual', status: text(deal.status),
      stage: stageOf(deal), owner_id: who(deal.owner_id), relationship_role: 'unknown', target_country: 'Unknown', need_type: 'other',
      business_need: text(deal.title), unknowns: '[]', flags: '[]', deal_model: text(deal.deal_model),
      stage_changed_at: text(deal.stage_changed_at), last_activity_at: text(deal.last_activity_at), ...dealColumns(deal),
      created_at: text(deal.created_at),
    });
  }
  write('leads', leads);
  for (const row of sessions) {
    if (row.opportunity_id !== null) {
      statements.push(`update public.search_sessions set lead_id = ${num(row.opportunity_id)} where id = ${num(row.id)};`);
    }
  }
  const leadFor = (deal: unknown) => (deal === null || deal === undefined ? null : leadOfDeal.get(Number(deal)) ?? null);

  // ---------------------------------------------------------------- contacts, suggested people included

  const oldContacts = all('contacts');
  const proposals = all('contact_proposals');
  // A suggestion confirmed and linked to a contact adds no second contact: its source and quote go onto that contact.
  const contactIds = new Set(oldContacts.map((row) => Number(row.id)));
  const isCarried = (row: Row) => row.contact_id !== null && contactIds.has(Number(row.contact_id));
  const carried = new Map(proposals.filter(isCarried).map((row) => [Number(row.contact_id), row]));
  let nextContact = nextId(oldContacts);
  const contactOfProposal = new Map<number, number>();
  for (const row of proposals) contactOfProposal.set(Number(row.id), isCarried(row) ? Number(row.contact_id) : nextContact++);
  const contacts: Record<string, Value>[] = oldContacts.map((row) => {
    const proposal = carried.get(Number(row.id));
    return {
      id: num(row.id), company_id: num(row.company_id), full_name: text(row.full_name), job_title: text(row.job_title),
      department: text(row.department), email: text(row.email), phone: text(row.phone), linkedin_url: text(row.linkedin_url),
      preferred_language: text(row.preferred_language), preferred_channel: text(row.preferred_channel), country: text(row.country),
      whatsapp_consent: bool(row.whatsapp_consent), opted_out_at: text(row.opted_out_at), verified: bool(row.verified),
      verified_source: text(row.verified_source), verified_by: who(row.verified_by), verified_at: text(row.verified_at),
      status: 'confirmed', lead_id: num(proposal?.opportunity_id), source_id: num(proposal?.source_id), source_quote: text(proposal?.quote),
      dismiss_reason: null, created_at: text(row.created_at),
    };
  });
  for (const row of proposals.filter((proposal) => !isCarried(proposal))) {
    contacts.push({
      id: contactOfProposal.get(Number(row.id)) ?? null, company_id: num(row.company_id), full_name: text(row.full_name),
      job_title: text(row.job_title), department: null, email: text(row.email), phone: null, linkedin_url: text(row.linkedin_url),
      preferred_language: 'he', preferred_channel: null, country: null, whatsapp_consent: false, opted_out_at: null, verified: false,
      verified_source: null, verified_by: null, verified_at: null,
      // proposed -> suggested; dismissed, or confirmed but its contact deleted since -> dismissed.
      status: row.status === 'proposed' ? 'suggested' : 'dismissed', lead_id: num(row.opportunity_id), source_id: num(row.source_id),
      source_quote: text(row.quote), dismiss_reason: text(row.dismiss_reason), created_at: text(row.created_at),
    });
  }
  write('contacts', contacts);

  // Per search template: when each listed company was last checked (rotation order).
  const checks = new Map<number, Record<string, unknown>>();
  for (const row of all('watch_checks')) {
    const entry = checks.get(Number(row.entry_id)) ?? {};
    entry[String(row.mandate_id)] = { at: isoTime(row.last_checked_at), session_id: num(row.last_run_id) };
    checks.set(Number(row.entry_id), entry);
  }
  write('watch_list_entries', all('watch_list_entries').map((row) => ({
    id: num(row.id), watch_list_id: num(row.list_id), name: text(row.name), name_key: text(row.name_key), website: text(row.website),
    domain: text(row.domain), country: text(row.country), notes: text(row.notes), card_data: text(row.card_data),
    lead_id: num(row.opportunity_id), checks: json(checks.get(Number(row.id)) ?? {}), created_at: text(row.created_at),
  })));

  write('evidence_facts', all('facts').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), field: text(row.field), value: text(row.value), source_id: num(row.source_id),
    quote: text(row.quote), entity_covered: text(row.entity_covered), search_session_id: num(row.run_id), checked_at: text(row.checked_at),
  })));

  // ---------------------------------------------------------------- one exclusion list

  const linked = new Set<number>();
  const blank = { name: null, name_key: null, domain: null, registry_number: null, value: null, company_id: null, contact_id: null, category: null, reason: null };
  write('exclusions', [
    ...all('blocked_companies').map((row) => {
      // A company is linked to one entry; a second entry for it keeps its name only.
      const company = row.company_id === null || linked.has(Number(row.company_id)) ? null : Number(row.company_id);
      if (company !== null) linked.add(company);
      return { ...blank, kind: 'company', name: text(row.name), name_key: text(row.name_key), domain: text(row.domain), company_id: company,
        category: text(row.category), reason: text(row.reason), created_by: who(row.blocked_by), created_at: text(row.created_at) };
    }),
    ...all('shepha_exclusions').map((row) => ({
      ...blank, kind: 'shepha', name: text(row.name), name_key: text(row.name_key), domain: text(row.domain),
      registry_number: text(row.registry_number), reason: text(row.note), created_by: who(row.imported_by), created_at: text(row.imported_at),
    })),
    ...all('suppressions').map((row) => ({
      ...blank, kind: text(row.kind), value: text(row.value), reason: text(row.reason), contact_id: num(row.contact_id),
      created_by: who(row.created_by), created_at: text(row.created_at),
    })),
  ], false);

  // ---------------------------------------------------------------- drafts, timeline, meetings, tasks

  // Only the two message kinds in real use are carried over; anything else is counted as left out below.
  write('drafts', all('approvals', "where kind in ('first_approach', 'approach_followup')").map((row) => ({
    id: num(row.id), kind: text(row.kind), channel: text(row.channel), lead_id: num(row.opportunity_id) ?? leadFor(row.deal_id),
    company_id: num(row.company_id), contact_id: num(row.contact_id), language: text(row.language), subject: text(row.subject),
    content: text(row.content), original_content: text(row.original_content), recipient_email: text(row.recipient_email),
    recipient_phone: text(row.recipient_phone), recipient_linkedin: text(row.recipient_linkedin), status: text(row.status),
    created_by: who(row.created_by), created_at: text(row.created_at), reviewed_by: who(row.reviewed_by), reviewed_at: text(row.reviewed_at),
    review_note: text(row.review_note), sent_by: who(row.sent_by), sent_at: text(row.sent_at),
  })));

  write('activities', all('interactions').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), lead_id: leadFor(row.deal_id), contact_id: num(row.contact_id), channel: text(row.channel),
    direction: text(row.direction), summary: text(row.summary), occurred_at: text(row.occurred_at), user_id: who(row.user_id),
    created_at: text(row.created_at),
  })));

  write('meetings', all('meetings').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), lead_id: leadFor(row.deal_id), contact_id: num(row.contact_id), title: text(row.title),
    scheduled_at: text(row.scheduled_at), duration_minutes: num(row.duration_minutes), location: text(row.location),
    attendees: text(row.attendees), status: text(row.status), summary: text(row.summary), decisions: text(row.decisions),
    organizer_id: who(row.organizer_id), created_at: text(row.created_at),
  })));

  // A task belongs to the listed person whose display name it carried (ignoring case and outer spaces).
  const tasks = all('tasks');
  const unmatched = [...new Set(tasks.map((row) => String(row.assignee)).filter((name) => profilesByName.get(nameOf(name))?.length !== 1))];
  if (unmatched.length > 0) {
    throw new Error(`These task assignees are not exactly one old user's display name: ${unmatched.join(', ')}.`);
  }
  write('tasks', tasks.map((row) => ({
    id: num(row.id), company_id: num(row.company_id), meeting_id: num(row.meeting_id), description: text(row.description),
    assignee_id: profilesByName.get(nameOf(row.assignee))?.[0] ?? null, due_date: text(row.due_date),
    is_client_commitment: bool(row.is_client_commitment), done: bool(row.done), created_at: text(row.created_at),
  })));

  write('message_templates', all('templates', "where kind = 'followup_email'").map((row) => ({
    id: num(row.id), kind: 'approach_followup', language: text(row.language), name: text(row.name), subject: text(row.subject),
    body: text(row.body), updated_at: text(row.updated_at),
  })));

  // History is kept under its old action names; sign-ins are not history of the data. Who decided a suggested person
  // and when has no column in the new model: it is written to the history as a status change, as the database does now.
  const history = all('audit_log', "where action <> 'auth.login'");
  let nextAudit = nextId(all('audit_log'));
  write('audit_log', [
    ...history.map((row) => ({
      id: num(row.id), actor_id: who(row.user_id), action: text(row.action), entity: text(row.entity),
      entity_id: row.entity_id === null ? null : String(row.entity_id), detail: text(row.detail), created_at: text(row.created_at),
    })),
    ...proposals.filter((row) => row.decided_at !== null).map((row) => ({
      id: nextAudit++, actor_id: who(row.decided_by), action: 'update', entity: 'contacts',
      entity_id: String(contactOfProposal.get(Number(row.id))),
      detail: `status | status: proposed -> ${row.status} (decided on suggested contact ${row.id} before 2026-12-10)`, created_at: text(row.decided_at),
    })),
  ]);

  const leftOut: Record<string, number> = {};
  for (const table of LEFT_OUT) leftOut[table] = countOf(table);
  leftOut['approvals (other kinds)'] = countOf('approvals', "where kind not in ('first_approach', 'approach_followup')");
  leftOut['templates (other kinds)'] = countOf('templates', "where kind <> 'followup_email'");
  leftOut['settings (AI, share links, view)'] = countOf('settings') - (counts.settings ?? 0);
  leftOut['audit_log (sign-ins)'] = countOf('audit_log', "where action = 'auth.login'");
  old.close();

  // The audit trigger would record the copy itself as hundreds of changes by nobody; switch it off for the copy only.
  const audited = `select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and t.tgname = 'audit'`;
  const toggle = (state: 'disable' | 'enable') =>
    `do $$ declare t text; begin for t in ${audited} loop execute format('alter table public.%I ${state} trigger audit', t); end loop; end $$;`;
  const resetIds = identityTables.map((table) =>
    `select setval(pg_get_serial_sequence('public.${table}', 'id'), coalesce((select max(id) from public.${table}), 0) + 1, false);`);

  const sql = ['begin;', toggle('disable'), ...statements, ...resetIds, toggle('enable'), 'commit;', ''].join('\n\n');
  return { sql, counts, leftOut };
}
