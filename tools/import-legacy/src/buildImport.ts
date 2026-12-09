// Reads the old app's SQLite file and returns SQL that fills the new schema (new names, real types).
// Pure mapping: no network, no writes. Old ids are kept so links between rows stay as they were.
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
  'oauth_states', 'watch_checks', 'calibration_examples', 'calibrations', 'contact_searches', 'ai_usage', 'replies',
  'approved_answers', 'discovery_questions', 'discovery_requests', 'criteria_options', 'data_source_keys'];

const SESSION_STATUS: Record<string, string> = { done: 'finished', failed: 'failed' };
const SKIP_REASON: Record<string, string> = { ymt_blocked: 'excluded' };

const literal = (value: Value): string => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  return `'${value.replaceAll("'", "''")}'`;
};

const bool = (value: unknown): boolean | null => (value === null || value === undefined ? null : Number(value) === 1);
const text = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

export function buildImport(sqlitePath: string, options: ImportOptions): ImportResult {
  const old = new DatabaseSync(sqlitePath, { readOnly: true });
  const all = (table: string, where = ''): Row[] => old.prepare(`select * from ${table} ${where} order by 1`).all() as Row[];
  const countOf = (table: string, where = '') => Number((old.prepare(`select count(*) as n from ${table} ${where}`).get() as Row).n);
  const statements: string[] = [];
  const counts: Record<string, number> = {};
  const identityTables: string[] = [];

  // People: every old user gets a profile; the e-mail decides who may sign in.
  const profileIds = new Map<number, string>();
  const profiles = all('users').map((user) => {
    const email = options.emails[String(user.username)];
    if (!email) throw new Error(`No e-mail given for the old user "${user.username}". Pass --email ${user.username}=<address>.`);
    const id = randomUUID();
    profileIds.set(Number(user.id), id);
    return { id, email: email.toLowerCase(), display_name: text(user.display_name), created_at: text(user.created_at) };
  });
  const who = (value: unknown): string | null => (value === null || value === undefined ? null : profileIds.get(Number(value)) ?? null);

  const write = (table: string, rows: Record<string, Value>[], identity = true) => {
    counts[table] = rows.length;
    if (identity) identityTables.push(table);
    if (rows.length === 0) return;
    const columns = Object.keys(rows[0]);
    for (let start = 0; start < rows.length; start += 100) {
      const tuples = rows.slice(start, start + 100).map((row) => `(${columns.map((column) => literal(row[column])).join(', ')})`);
      statements.push(`insert into public.${table} (${columns.join(', ')}) values\n${tuples.join(',\n')};`);
    }
  };

  write('profiles', profiles, false);
  write('settings', all('settings').filter((row) => KEPT_SETTINGS.includes(String(row.key)))
    .map((row) => ({ key: text(row.key), value: text(row.value) })), false);

  write('workflows', all('workflows').map((row) => ({
    id: num(row.id), name_he: text(row.name_he), name_en: text(row.name_en), stages: text(row.stages), active: bool(row.active),
  })));

  write('offerings', all('services').map((row) => ({
    code: text(row.code), line: text(row.line), name_en: text(row.name_en), name_he: text(row.name_he),
    status: text(row.status), sort: num(row.sort), updated_at: text(row.updated_at),
  })), false);

  write('companies', all('companies').map((row) => ({
    id: num(row.id), name: text(row.name), industry: text(row.industry), country: text(row.country), website: text(row.website),
    general_email: text(row.general_email), general_phone: text(row.general_phone), linkedin_page_url: text(row.linkedin_page_url),
    contact_page_url: text(row.contact_page_url), routes_source_url: text(row.routes_source_url),
    employee_count: num(row.employee_count), annual_revenue_usd: num(row.annual_revenue_usd), is_client: bool(row.is_client),
    notes: text(row.notes), origin: text(row.origin), parent_company: text(row.parent_company), business_unit: text(row.business_unit),
    israel_connection: text(row.israel_connection), incorporation_country: text(row.incorporation_country), hq_country: text(row.hq_country),
    model_primary: text(row.model_primary), model_secondary: text(row.model_secondary), sector: text(row.sector), subsector: text(row.subsector),
    customer_types: text(row.customer_types), customer_markets: text(row.customer_markets),
    employees_min: num(row.employees_min), employees_max: num(row.employees_max), employees_as_of: text(row.employees_as_of),
    revenue_usd_min: num(row.revenue_usd_min), revenue_usd_max: num(row.revenue_usd_max), revenue_fiscal_year: num(row.revenue_fiscal_year),
    revenue_basis: text(row.revenue_basis), revenue_original: text(row.revenue_original), ownership: text(row.ownership),
    export_proof: text(row.export_proof), registry_number: text(row.registry_number), description: text(row.description),
    outreach_owner_id: who(row.outreach_owner_id), created_at: text(row.created_at), updated_at: text(row.updated_at),
  })));

  write('company_aliases', all('company_aliases').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), name: text(row.name), name_key: text(row.name_key),
    source_url: text(row.source_url), created_at: text(row.created_at),
  })));

  write('contacts', all('contacts').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), full_name: text(row.full_name), job_title: text(row.job_title),
    department: text(row.department), email: text(row.email), phone: text(row.phone), linkedin_url: text(row.linkedin_url),
    preferred_language: text(row.preferred_language), preferred_channel: text(row.preferred_channel), country: text(row.country),
    whatsapp_consent: bool(row.whatsapp_consent), opted_out_at: text(row.opted_out_at), verified: bool(row.verified),
    verified_source: text(row.verified_source), verified_by: who(row.verified_by), verified_at: text(row.verified_at),
    created_at: text(row.created_at),
  })));

  write('watch_lists', all('watch_lists').map((row) => ({
    id: num(row.id), name: text(row.name), source_url: text(row.source_url), source_note: text(row.source_note),
    created_by: who(row.created_by), created_at: text(row.created_at),
  })));

  // Templates first without their current version (the two tables point at each other); set after the versions exist.
  const templates = all('mandates');
  write('search_templates', templates.map((row) => ({
    id: num(row.id), code: text(row.code), name: text(row.name), owner_id: who(row.owner_id), status: text(row.status),
    default_batch: Math.max(10, Number(row.default_batch)), // the old app raised smaller sizes to 10 at start-up
    freshness_days: num(row.freshness_days), default_workflow_id: num(row.default_workflow_id),
    default_deal_model: text(row.default_deal_model), created_at: text(row.created_at),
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

  // Sessions first without the card they re-checked; set after the cards exist.
  const sessions = all('research_runs');
  write('search_sessions', sessions.map((row) => {
    const status = SESSION_STATUS[String(row.status)];
    return {
      id: num(row.id), search_template_id: num(row.mandate_id), search_template_version_id: num(row.mandate_version_id),
      requested_by: who(row.requested_by), batch_size: num(row.batch_size), watch_list_id: num(row.watch_list_id),
      status: status ?? 'failed', companies_checked: num(row.companies_checked), candidates_found: num(row.candidates_found),
      cards_created: num(row.cards_created), duplicates: num(row.duplicates), filtered: num(row.filtered),
      error: status ? text(row.error) : `Not finished in the old app (status: ${row.status}).`,
      started_at: text(row.started_at), finished_at: text(row.finished_at), created_at: text(row.created_at),
    };
  }));

  write('lead_cards', all('opportunities').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), search_template_id: num(row.mandate_id),
    search_template_version_id: num(row.mandate_version_id), search_session_id: num(row.run_id), owner_id: who(row.owner_id),
    relationship_role: text(row.relationship_role), target_country: text(row.target_country), need_type: text(row.need_type),
    business_need: text(row.business_need), evidence_source_id: num(row.evidence_source_id), evidence_date: text(row.evidence_date),
    evidence_quote: text(row.evidence_quote), verdict: text(row.verdict), trigger_kind: text(row.trigger_kind),
    trigger_strength: text(row.trigger_strength), trigger_live: bool(row.trigger_live), trigger_checked_at: text(row.trigger_checked_at),
    subsector_fit: text(row.subsector_fit), service_code: text(row.service_code), originator: text(row.originator),
    defer_until: text(row.defer_until), verdict_reason: text(row.verdict_reason), reason_to_act: text(row.reason_to_act),
    proposed_service: text(row.proposed_service), unknowns: text(row.unknowns), flags: text(row.flags), status: text(row.status),
    decision_reason: text(row.decision_reason), decision_note: text(row.decision_note), decided_by: who(row.decided_by),
    decided_at: text(row.decided_at), opened_at: text(row.opened_at), review_seconds: num(row.review_seconds), created_at: text(row.created_at),
  })));
  for (const row of sessions) {
    if (row.opportunity_id !== null) {
      statements.push(`update public.search_sessions set lead_card_id = ${num(row.opportunity_id)} where id = ${num(row.id)};`);
    }
  }

  write('watch_list_entries', all('watch_list_entries').map((row) => ({
    id: num(row.id), watch_list_id: num(row.list_id), name: text(row.name), name_key: text(row.name_key), website: text(row.website),
    domain: text(row.domain), country: text(row.country), notes: text(row.notes), card_data: text(row.card_data),
    lead_card_id: num(row.opportunity_id), created_at: text(row.created_at),
  })));

  write('evidence_facts', all('facts').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), field: text(row.field), value: text(row.value), source_id: num(row.source_id),
    quote: text(row.quote), entity_covered: text(row.entity_covered), search_session_id: num(row.run_id), checked_at: text(row.checked_at),
  })));

  write('company_markets', all('company_markets').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), market: text(row.market), status: text(row.status), fit: text(row.fit),
    note: text(row.note), source_id: num(row.source_id), checked_at: text(row.checked_at),
  })));

  write('suggested_contacts', all('contact_proposals').map((row) => ({
    id: num(row.id), lead_card_id: num(row.opportunity_id), company_id: num(row.company_id), full_name: text(row.full_name),
    name_key: text(row.name_key), job_title: text(row.job_title), email: text(row.email), linkedin_url: text(row.linkedin_url),
    source_id: num(row.source_id), quote: text(row.quote), status: text(row.status), dismiss_reason: text(row.dismiss_reason),
    contact_id: num(row.contact_id), decided_by: who(row.decided_by), decided_at: text(row.decided_at), created_at: text(row.created_at),
  })));

  write('excluded_companies', all('blocked_companies').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), name: text(row.name), name_key: text(row.name_key), domain: text(row.domain),
    category: text(row.category), reason: text(row.reason), excluded_by: who(row.blocked_by), created_at: text(row.created_at),
  })));

  write('shepha_exclusions', all('shepha_exclusions').map((row) => ({
    id: num(row.id), name: text(row.name), name_key: text(row.name_key), domain: text(row.domain),
    registry_number: text(row.registry_number), note: text(row.note), imported_by: who(row.imported_by), imported_at: text(row.imported_at),
  })));

  write('skipped_companies', all('run_drops').map((row) => ({
    id: num(row.id), search_session_id: num(row.run_id), company_name: text(row.company_name), website: text(row.website),
    reason: SKIP_REASON[String(row.reason)] ?? text(row.reason), detail: text(row.detail), source_url: text(row.source_url),
    created_at: text(row.created_at),
  })));

  write('deals', all('deals').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), workflow_id: num(row.workflow_id), title: text(row.title), stage: text(row.stage),
    status: text(row.status), owner_id: who(row.owner_id), deal_model: text(row.deal_model),
    expected_value_usd: num(row.expected_value_usd), actual_revenue_usd: num(row.actual_revenue_usd), followups_sent: num(row.followups_sent),
    stage_changed_at: text(row.stage_changed_at), last_activity_at: text(row.last_activity_at), closed_at: text(row.closed_at),
    close_reason: text(row.close_reason), close_note: text(row.close_note), lead_card_id: num(row.opportunity_id), created_at: text(row.created_at),
  })));

  // Only the two message kinds in real use are carried over; anything else is counted as left out below.
  write('drafts', all('approvals', "where kind in ('first_approach', 'approach_followup')").map((row) => ({
    id: num(row.id), kind: text(row.kind), channel: text(row.channel), lead_card_id: num(row.opportunity_id), company_id: num(row.company_id),
    deal_id: num(row.deal_id), contact_id: num(row.contact_id), language: text(row.language), subject: text(row.subject),
    content: text(row.content), original_content: text(row.original_content), recipient_email: text(row.recipient_email),
    recipient_phone: text(row.recipient_phone), recipient_linkedin: text(row.recipient_linkedin), status: text(row.status),
    created_by: who(row.created_by), created_at: text(row.created_at), reviewed_by: who(row.reviewed_by), reviewed_at: text(row.reviewed_at),
    review_note: text(row.review_note), sent_by: who(row.sent_by), sent_at: text(row.sent_at),
  })));

  write('activities', all('interactions').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), deal_id: num(row.deal_id), contact_id: num(row.contact_id), channel: text(row.channel),
    direction: text(row.direction), summary: text(row.summary), occurred_at: text(row.occurred_at), user_id: who(row.user_id),
    created_at: text(row.created_at),
  })));

  write('meetings', all('meetings').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), deal_id: num(row.deal_id), contact_id: num(row.contact_id), title: text(row.title),
    scheduled_at: text(row.scheduled_at), duration_minutes: num(row.duration_minutes), location: text(row.location),
    attendees: text(row.attendees), status: text(row.status), summary: text(row.summary), decisions: text(row.decisions),
    organizer_id: who(row.organizer_id), created_at: text(row.created_at),
  })));

  write('tasks', all('tasks').map((row) => ({
    id: num(row.id), company_id: num(row.company_id), meeting_id: num(row.meeting_id), description: text(row.description),
    assignee: text(row.assignee), due_date: text(row.due_date), is_client_commitment: bool(row.is_client_commitment), done: bool(row.done),
    created_at: text(row.created_at),
  })));

  write('do_not_contact_entries', all('suppressions').map((row) => ({
    id: num(row.id), kind: text(row.kind), value: text(row.value), reason: text(row.reason), contact_id: num(row.contact_id),
    created_by: who(row.created_by), created_at: text(row.created_at),
  })));

  write('message_templates', all('templates', "where kind = 'followup_email'").map((row) => ({
    id: num(row.id), kind: 'approach_followup', language: text(row.language), name: text(row.name), subject: text(row.subject),
    body: text(row.body), updated_at: text(row.updated_at),
  })));

  // History is kept under its old action names; sign-ins are not history of the data.
  write('audit_log', all('audit_log', "where action <> 'auth.login'").map((row) => ({
    id: num(row.id), actor_id: who(row.user_id), action: text(row.action), entity: text(row.entity),
    entity_id: row.entity_id === null ? null : String(row.entity_id), detail: text(row.detail), created_at: text(row.created_at),
  })));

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
