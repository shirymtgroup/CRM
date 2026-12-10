// Rehearsal of migration 8 (docs/SCHEMA_SIMPLIFICATION.md): data in the old shape (migrations 1-7), then the
// migration, then every row and value is looked for in its new place.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, applyMigration, migrationFiles } from './helpers.mjs';

const SIMPLIFY = migrationFiles().find((file) => file.startsWith('20261209000008'));
const CORRECTIONS = migrationFiles().find((file) => file.startsWith('20261209000009'));
const OLD_TABLES = ['profiles', 'settings', 'audit_log', 'workflows', 'offerings', 'companies', 'company_aliases', 'contacts',
  'watch_lists', 'search_templates', 'search_template_versions', 'evidence_sources', 'search_sessions', 'lead_cards',
  'watch_list_entries', 'watch_list_checks', 'evidence_facts', 'company_markets', 'suggested_contacts', 'excluded_companies',
  'shepha_exclusions', 'skipped_companies', 'deals', 'drafts', 'activities', 'meetings', 'tasks', 'do_not_contact_entries',
  'message_templates'];

let db;
let dana;
let avi;
let before8;

const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params = []) => (await all(sql, params))[0];
const count = async (table, where = '') => Number((await one(`select count(*) as n from public.${table} ${where}`)).n);
const iso = (value) => (value === null ? null : new Date(value).toISOString());

/** Every old table gets rows, written as the database owner the way the import tool writes them. */
async function loadOldShape() {
  await db.exec(`
    insert into settings (key, value) values ('stale_days', '14');
    insert into offerings (code, line, name_en, name_he, status, sort) values ('IL-1', 'IL', 'One', 'אחת', 'ready', 1);
    insert into message_templates (kind, language, name, subject, body) values ('approach_followup', 'en', 'Follow-up', 'Re', 'Body');
    insert into workflows (id, name_he, name_en, stages) values
      (1, 'מלא', 'Full', '["research","outreach","call","meeting","proposal","contract"]'),
      (2, 'קצר', 'Short', '["research","meeting"]');

    insert into companies (id, name, industry, country, hq_country, employee_count, annual_revenue_usd, employees_min, employees_max,
      revenue_usd_min, revenue_usd_max, notes, created_at, updated_at) values
      (1, 'Acme Foods Ltd.', 'Food', 'Israel', 'Israel', 120, 5000000, null, null, null, null, null, '2025-01-01', '2026-01-01'),
      (2, 'Beta', 'Tech', 'Israel', 'Germany', 50, 9000000, 100, 200, 1000000, 2000000, 'Old note', '2025-01-01', '2026-01-01'),
      (3, 'Gamma', 'Tech', 'Israel', null, 150, null, 100, 200, null, null, null, '2025-01-01', '2026-01-01');
    insert into company_aliases (id, company_id, name, name_key, source_url) values
      (1, 1, 'אקמה בע"מ', 'אקמה', 'https://example.com/he'), (2, 1, 'Acme Group', 'acme', null);
    insert into evidence_sources (id, url, kind) select g, 'https://example.com/source/' || g, 'web' from generate_series(1, 20) g;
    insert into company_markets (company_id, market, status, fit, note, source_id, checked_at) values
      (1, 'india', 'exploring', 'fit', 'Trade show', 20, '2026-10-01T00:00:00Z'),
      (1, 'japan', 'not_active', 'unknown', null, null, '2026-10-02T00:00:00Z');

    insert into contacts (id, company_id, full_name, department, email, created_at) values
      (61, 1, 'Noa Levi', 'sales', 'noa@acme.example', '2026-11-10T00:00:00Z'),
      (62, 1, 'Eli Bar', 'management', 'eli@acme.example', '2026-11-10T00:00:00Z');

    insert into search_templates (id, code, name, default_workflow_id, default_deal_model) values
      (21, 'IN1', 'India', 2, 'commission'), (22, 'JP1', 'Japan', null, null);
    insert into search_template_versions (id, search_template_id, version, target_countries, need_types, accept_rule, false_positives,
      proposed_service, change_note) values
      (23, 21, 1, '["India"]', '[]', 'r', '[]', 's', 'first'), (24, 22, 1, '["Japan"]', '[]', 'r', '[]', 's', 'first');
    update search_templates set current_version_id = 23 where id = 21;
    update search_templates set current_version_id = 24 where id = 22;

    insert into search_sessions (id, search_template_id, search_template_version_id, batch_size, status, cards_created, via_agent) values
      (31, 21, 23, 10, 'finished', 3, true), (32, 21, 23, 10, 'open', 0, false);
  `);
  await db.query(`update search_sessions set requested_by = $1`, [dana]);

  // One card per status, and accepted cards whose deals sit in every old stage and status.
  const cards = [
    [101, 'draft'], [102, 'needs_review'], [103, 'manual_assignment'], [104, 'verify'], [105, 'deferred'], [106, 'rejected'],
    [107, 'accepted'], [108, 'accepted'], [109, 'accepted'], [110, 'accepted'], [111, 'accepted'], [112, 'accepted'],
    [113, 'accepted'], [114, 'accepted'], [115, 'accepted'], [116, 'rejected']];
  for (const [id, status] of cards) {
    await db.query(
      `insert into lead_cards (id, company_id, search_template_id, search_template_version_id, search_session_id, owner_id, relationship_role,
         target_country, need_type, business_need, evidence_source_id, evidence_date, evidence_quote, status, created_at)
       values ($1, $2, 21, 23, 31, $3, 'client', 'India', 'sourcing', $4, $5, '2026-11-01', $6, $7, '2026-11-02T00:00:00Z')`,
      [id, id === 116 ? 3 : 1, id === 103 ? null : dana, `Need ${id}`, id - 100, `Quote ${id}`, status]);
  }
  await db.query(
    `update lead_cards set verdict = 'match', trigger_kind = 'trade_show', trigger_strength = 'strong', trigger_live = true,
       trigger_checked_at = '2026-11-03T00:00:00Z', subsector_fit = 'priority', service_code = 'IL-1', originator = 'agent:IN1',
       verdict_reason = 'fits', reason_to_act = 'now', proposed_service = 'entry', unknowns = '["size"]', flags = '["below_floor"]',
       evidence_check = 'confirmed', decision_note = 'go', decided_by = $1, decided_at = '2026-11-04T00:00:00Z',
       opened_at = '2026-11-03T23:00:00Z', review_seconds = 3600, replied_at = '2026-11-20T00:00:00Z', via_agent = true
     where id = 107`, [dana]);
  await db.query(`update lead_cards set defer_until = '2027-03-01', decision_note = 'later' where id = 105`);
  await db.query(`update lead_cards set decision_reason = 'wrong_market' where id in (106, 116)`);
  await db.query(`update lead_cards set decided_at = '2026-11-05T00:00:00Z' where id = 115`);
  await db.query(`update search_sessions set lead_card_id = 107 where id = 32`);

  const deals = [
    // id, card, company, workflow, stage, status, close reason
    [201, 107, 1, 1, 'research', 'open', null], [202, 108, 1, 1, 'outreach', 'open', null], [203, 109, 1, 1, 'call', 'open', null],
    [204, 110, 1, 1, 'meeting', 'open', null], [205, 111, 1, 1, 'proposal', 'open', null], [206, 112, 1, 1, 'contract', 'open', null],
    [207, 113, 1, 1, 'contract', 'won', null], [208, 114, 1, 1, 'proposal', 'lost', 'not_relevant'],
    [209, 116, 3, 2, 'meeting', 'lost', 'no_answer'], [210, null, 2, 2, 'meeting', 'open', null]];
  for (const [id, card, company, workflow, stage, status, reason] of deals) {
    await db.query(
      `insert into deals (id, company_id, workflow_id, title, stage, status, owner_id, deal_model, expected_value_usd, actual_revenue_usd,
         followups_sent, stage_changed_at, last_activity_at, closed_at, close_reason, close_note, lead_card_id, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, 'brokerage_fee', $8, $9, 1, '2026-11-06T00:00:00Z', '2026-11-07T00:00:00Z', $10, $11, $12, $13, '2026-11-04T00:00:00Z')`,
      [id, company, workflow, id === 210 ? 'Hand deal' : `IN1: Need ${card}`, stage, status, id === 201 ? avi : dana, id * 10, id === 207 ? 99000 : 0,
        status === 'open' ? null : '2026-11-08T00:00:00Z', reason, reason ? `note ${id}` : null, card]);
  }

  await db.exec(`
    insert into watch_lists (id, name) values (41, 'Exhibitors');
    insert into watch_list_entries (id, watch_list_id, name, name_key, lead_card_id) values (51, 41, 'Acme', 'acme', 107), (52, 41, 'Delta', 'delta', null);
    insert into watch_list_checks (entry_id, search_template_id, last_checked_at, last_session_id) values
      (51, 21, '2026-11-01T00:00:00Z', 31), (51, 22, '2026-11-02T00:00:00Z', null), (52, 21, '2026-11-03T00:00:00Z', 31);
    insert into evidence_facts (company_id, field, value, source_id, search_session_id) values (1, 'employees', '120', 1, 31);
    insert into skipped_companies (id, search_session_id, company_name, website, reason, detail, source_url, via_agent, created_at) values
      (1, 31, 'Old Co', 'https://old.example', 'stale', 'two years', 'https://example.com/old', true, '2026-11-01T00:00:00Z'),
      (2, 31, 'Twin Co', null, 'duplicate', null, null, true, '2026-11-01T01:00:00Z');
  `);
  await db.query(
    `insert into suggested_contacts (id, lead_card_id, company_id, full_name, name_key, job_title, email, linkedin_url, source_id, quote,
       status, dismiss_reason, contact_id, decided_by, decided_at, via_agent, created_at) values
       (71, 107, 1, 'Ruth Gal', 'ruth gal', 'VP Sales', null, 'https://linkedin.com/in/ruth', 7, 'Ruth Gal, VP Sales', 'proposed', null, null, null, null, true, '2026-11-09T00:00:00Z'),
       (72, 107, 1, 'Noa Levi', 'noa levi', 'CEO', 'noa@acme.example', null, 7, 'Noa Levi, CEO', 'confirmed', null, 61, $1, '2026-11-10T00:00:00Z', true, '2026-11-09T00:00:00Z'),
       (73, 108, 1, 'Old Guy', 'old guy', 'CTO', null, null, 8, 'Old Guy, CTO', 'dismissed', 'wrong_or_outdated', null, $1, '2026-11-11T00:00:00Z', true, '2026-11-09T00:00:00Z'),
       (74, 108, 1, 'Deleted Dan', 'deleted dan', 'COO', null, null, 8, 'Dan, COO', 'confirmed', null, null, $1, '2026-11-12T00:00:00Z', true, '2026-11-09T00:00:00Z')`,
    [dana]);
  await db.query(
    `insert into excluded_companies (id, company_id, name, name_key, domain, category, reason, excluded_by, created_at) values
       (81, 2, 'Beta', 'beta', 'beta.example', 'competitor', 'first', $1, '2026-10-01T00:00:00Z'),
       (82, 2, 'Beta again', 'beta', null, null, 'second', $1, '2026-10-02T00:00:00Z'),
       (83, null, 'Loose Ltd', 'loose', 'loose.example', null, null, null, '2026-10-03T00:00:00Z')`, [dana]);
  await db.query(`insert into shepha_exclusions (id, name, name_key, domain, registry_number, note, imported_by, imported_at) values
       (84, 'Shepha Client', 'shepha client', 'shepha.example', '51-123', 'from Excel', $1, '2026-09-01T00:00:00Z')`, [dana]);
  await db.query(`insert into do_not_contact_entries (id, kind, value, reason, contact_id, created_by, created_at) values
       (85, 'email', 'eli@acme.example', 'asked', 62, $1, '2026-10-05T00:00:00Z'),
       (86, 'phone', '972500000000', null, null, null, '2026-10-06T00:00:00Z')`, [dana]);

  await db.query(
    `insert into drafts (id, kind, lead_card_id, deal_id, company_id, contact_id, language, content, status, created_by) values
       (91, 'first_approach', 107, null, 1, 61, 'en', 'Hello', 'sent', $1),
       (92, 'approach_followup', null, 202, 1, null, 'en', 'Again', 'pending', $1),
       (93, 'approach_followup', 108, 203, 1, null, 'en', 'Both', 'pending', $1),
       (94, 'first_approach', null, null, 1, 62, 'he', 'שלום', 'rejected', $1)`, [dana]);
  await db.exec(`
    insert into activities (id, company_id, deal_id, channel, direction, summary, occurred_at) values
      (95, 1, 201, 'phone', 'outbound', 'call', '2026-11-05T00:00:00Z'),
      (96, 2, 210, 'note', 'internal', 'stage: research → meeting', '2026-11-05T00:00:00Z'),
      (97, 1, null, 'email', 'inbound', 'reply', '2026-11-05T00:00:00Z');
    insert into meetings (id, company_id, deal_id, contact_id, title, scheduled_at, status, summary) values
      (98, 1, 203, 61, 'Intro', '2026-11-15T00:00:00Z', 'done', 'went well'),
      (99, 2, 210, null, 'Demo', '2026-12-15T00:00:00Z', 'scheduled', null);
    insert into tasks (id, company_id, meeting_id, description, assignee, due_date, is_client_commitment, done) values
      (100, 1, null, 'Call Noa', ' dana ', '2026-12-20', false, false),
      (101, 1, 98, 'Send deck', ' avi COHEN ', null, false, true);
  `);
  await db.query(`insert into audit_log (actor_id, action, entity, entity_id, detail) values ($1, 'opportunity.accept', 'lead_cards', '107', 'old')`, [dana]);
  // The insert trigger sets via_agent from the request; rows that came from an agent are marked afterwards.
  await db.exec(`update search_sessions set via_agent = true where id = 31; update suggested_contacts set via_agent = true;
    update skipped_companies set via_agent = true;`);
}

before(async () => {
  db = await createDatabase({ stopBefore: '20261209000008' });
  dana = await addMember(db, 'dana@example.com', 'Dana');
  avi = await addMember(db, 'avi@example.com', 'Avi Cohen');
  await loadOldShape();
  before8 = {};
  for (const table of OLD_TABLES) before8[table] = await count(table);
  before8.auditLog = await count('audit_log');
  await applyMigration(db, SIMPLIFY);
});

test('the rehearsal data fills every old table', () => {
  for (const table of OLD_TABLES) assert.ok(before8[table] > 0, `${table} is empty in the rehearsal data`);
});

test('29 tables become 20', async () => {
  const tables = (await all(`select tablename from pg_tables where schemaname = 'public' order by 1`)).map((r) => r.tablename);
  assert.equal(Object.keys(before8).length - 1, 29);
  assert.deepEqual(tables, ['activities', 'audit_log', 'companies', 'contacts', 'drafts', 'evidence_facts', 'evidence_sources', 'exclusions',
    'leads', 'meetings', 'message_templates', 'offerings', 'profiles', 'search_sessions', 'search_template_versions', 'search_templates',
    'settings', 'tasks', 'watch_list_entries', 'watch_lists']);
  const functions = (await all(`select proname from pg_proc where proname in ('decide_lead_card', 'close_lead_card', 'reopen_lead_card',
    'open_default_deal', 'display_name_of', 'workflow_rules', 'deal_rules', 'deal_stage_note')`));
  assert.deepEqual(functions, []);
});

test('tables that stay keep every row', async () => {
  for (const table of ['profiles', 'settings', 'offerings', 'companies', 'watch_lists', 'search_templates', 'search_template_versions',
    'evidence_sources', 'search_sessions', 'watch_list_entries', 'evidence_facts', 'drafts', 'activities', 'meetings', 'tasks', 'message_templates']) {
    assert.equal(await count(table), before8[table], table);
  }
});

test('one lead per card (same id) plus one per deal without a card', async () => {
  assert.equal(await count('leads'), before8.lead_cards + 1);
  const ids = (await all(`select id from leads order by id`)).map((r) => Number(r.id));
  assert.deepEqual(ids.slice(0, 16), [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116]);
  assert.equal(ids[16], 117); // the deal without a card takes the next id
});

test('status and stage follow the mapping', async () => {
  const rows = await all(`select id, status, stage, deal_model from leads order by id`);
  const got = Object.fromEntries(rows.map((r) => [Number(r.id), [r.status, r.stage, r.deal_model]]));
  assert.deepEqual(got, {
    101: ['needs_review', null, null], 102: ['needs_review', null, null], 103: ['manual_assignment', null, null],
    104: ['verify', null, null], 105: ['deferred', null, null], 106: ['rejected', null, null],
    107: ['open', 'approach', 'brokerage_fee'], 108: ['open', 'approach', 'brokerage_fee'], 109: ['open', 'meeting', 'brokerage_fee'],
    110: ['open', 'meeting', 'brokerage_fee'], 111: ['open', 'quote', 'brokerage_fee'], 112: ['open', 'quote', 'brokerage_fee'],
    113: ['won', 'quote', 'brokerage_fee'], 114: ['lost', 'quote', 'brokerage_fee'],
    115: ['open', 'approach', 'commission'],          // accepted without a deal: the template's model
    116: ['rejected', 'meeting', 'brokerage_fee'],    // a rejected card that had a deal keeps the deal's values
    117: ['open', 'meeting', 'brokerage_fee'],        // the deal without a card
  });
});

test('the card values and the deal values arrive on the lead', async () => {
  const lead = await one(`select * from leads where id = 107`);
  assert.equal(lead.origin, 'research');
  assert.equal(lead.company_id, 1);
  assert.equal(lead.owner_id, avi);          // the deal's owner works the lead
  assert.equal(Number(lead.search_template_id), 21);
  assert.equal(Number(lead.search_template_version_id), 23);
  assert.equal(Number(lead.search_session_id), 31);
  assert.equal(lead.business_need, 'Need 107');
  assert.equal(Number(lead.evidence_source_id), 7);
  assert.equal(lead.evidence_quote, 'Quote 107');
  assert.equal(lead.evidence_check, 'confirmed');
  assert.deepEqual([lead.verdict, lead.trigger_kind, lead.trigger_strength, lead.trigger_live, lead.subsector_fit, lead.service_code, lead.originator],
    ['match', 'trade_show', 'strong', true, 'priority', 'IL-1', 'agent:IN1']);
  assert.deepEqual([lead.verdict_reason, lead.reason_to_act, lead.proposed_service, lead.unknowns, lead.flags],
    ['fits', 'now', 'entry', ['size'], ['below_floor']]);
  assert.deepEqual([lead.decision_note, lead.decided_by, iso(lead.decided_at), iso(lead.opened_at), lead.review_seconds, iso(lead.replied_at)],
    ['go', dana, '2026-11-04T00:00:00.000Z', '2026-11-03T23:00:00.000Z', 3600, '2026-11-20T00:00:00.000Z']);
  assert.equal(lead.via_agent, true);
  assert.equal(iso(lead.created_at), '2026-11-02T00:00:00.000Z');
  assert.equal(Number(lead.expected_value_usd), 2010);
  assert.equal(iso(lead.stage_changed_at), '2026-11-06T00:00:00.000Z');
  // The activity on the old deal was copied with its id, so the clock stays as the deal had it.
  assert.equal(iso(lead.last_activity_at), '2026-11-07T00:00:00.000Z');

  const won = await one(`select actual_revenue_usd, closed_at, close_reason from leads where id = 113`);
  assert.deepEqual([Number(won.actual_revenue_usd), iso(won.closed_at), won.close_reason], [99000, '2026-11-08T00:00:00.000Z', null]);
  const lost = await one(`select closed_at, close_reason, close_note from leads where id = 114`);
  assert.deepEqual([iso(lost.closed_at), lost.close_reason, lost.close_note], ['2026-11-08T00:00:00.000Z', 'not_relevant', 'note 208']);
  const deferred = await one(`select defer_until::text as d, decision_note from leads where id = 105`);
  assert.deepEqual(deferred, { d: '2027-03-01', decision_note: 'later' });
  const rejected = await one(`select decision_reason, closed_at, close_reason from leads where id = 116`);
  assert.deepEqual([rejected.decision_reason, iso(rejected.closed_at), rejected.close_reason], ['wrong_market', '2026-11-08T00:00:00.000Z', 'no_answer']);
  const noDeal = await one(`select stage_changed_at, last_activity_at, closed_at from leads where id = 115`);
  assert.deepEqual([iso(noDeal.stage_changed_at), iso(noDeal.last_activity_at), noDeal.closed_at], ['2026-11-05T00:00:00.000Z', '2026-11-05T00:00:00.000Z', null]);
  assert.equal((await one(`select owner_id from leads where id = 103`)).owner_id, null);

  const byHand = await one(`select * from leads where id = 117`);
  assert.deepEqual([byHand.origin, byHand.company_id, byHand.business_need, byHand.evidence_source_id, byHand.owner_id, Number(byHand.expected_value_usd)],
    ['manual', 2, 'Hand deal', null, dana, 2100]);
});

test('drafts, activities, meetings and sessions point at the lead', async () => {
  const drafts = Object.fromEntries((await all(`select id, lead_id from drafts`)).map((r) => [Number(r.id), r.lead_id === null ? null : Number(r.lead_id)]));
  assert.deepEqual(drafts, { 91: 107, 92: 108, 93: 108, 94: null });
  const activities = Object.fromEntries((await all(`select id, lead_id from activities`)).map((r) => [Number(r.id), r.lead_id === null ? null : Number(r.lead_id)]));
  assert.deepEqual(activities, { 95: 107, 96: 117, 97: null });
  const meetings = await all(`select id, lead_id, status, summary from meetings order by id`);
  assert.deepEqual(meetings.map((m) => [Number(m.id), Number(m.lead_id), m.status, m.summary]), [[98, 109, 'done', 'went well'], [99, 117, 'scheduled', null]]);
  assert.equal(Number((await one(`select lead_id from search_sessions where id = 32`)).lead_id), 107);
  assert.equal(Number((await one(`select lead_id from watch_list_entries where id = 51`)).lead_id), 107);
  for (const [table, column] of [['drafts', 'deal_id'], ['activities', 'deal_id'], ['meetings', 'deal_id'], ['drafts', 'lead_card_id'],
    ['search_sessions', 'lead_card_id'], ['watch_list_entries', 'lead_card_id'], ['search_templates', 'default_workflow_id'], ['tasks', 'assignee'],
    ['companies', 'employee_count'], ['companies', 'annual_revenue_usd'], ['companies', 'hq_country']]) {
    const gone = await one(`select count(*)::int as n from information_schema.columns where table_schema = 'public' and table_name = $1 and column_name = $2`, [table, column]);
    assert.equal(gone.n, 0, `${table}.${column} should be gone`);
  }
});

test('every lead reference resolves', async () => {
  for (const [table, column] of [['drafts', 'lead_id'], ['activities', 'lead_id'], ['meetings', 'lead_id'], ['contacts', 'lead_id'],
    ['search_sessions', 'lead_id'], ['watch_list_entries', 'lead_id'], ['tasks', 'lead_id']]) {
    const dangling = await one(`select count(*)::int as n from public.${table} t where t.${column} is not null and not exists (select 1 from public.leads l where l.id = t.${column})`);
    assert.equal(dangling.n, 0, `${table}.${column}`);
    const fk = await one(`select count(*)::int as n from pg_constraint where contype = 'f' and conrelid = $1::regclass and confrelid = 'public.leads'::regclass`, [`public.${table}`]);
    assert.equal(fk.n, 1, `${table}.${column} has a foreign key to leads`);
  }
  for (const [table, column, target] of [['contacts', 'source_id', 'evidence_sources'], ['exclusions', 'company_id', 'companies'],
    ['exclusions', 'contact_id', 'contacts'], ['tasks', 'assignee_id', 'profiles'], ['tasks', 'meeting_id', 'meetings']]) {
    const dangling = await one(`select count(*)::int as n from public.${table} t where t.${column} is not null and not exists (select 1 from public.${target} x where x.id = t.${column})`);
    assert.equal(dangling.n, 0, `${table}.${column}`);
  }
});

test('suggested people become contacts; one already confirmed adds no second contact', async () => {
  assert.equal(await count('contacts'), before8.contacts + 3);
  const noa = await one(`select * from contacts where id = 61`);
  assert.deepEqual([noa.status, noa.full_name, noa.department, Number(noa.source_id), noa.source_quote, Number(noa.lead_id), noa.via_agent],
    ['confirmed', 'Noa Levi', 'sales', 7, 'Noa Levi, CEO', 107, false]);
  assert.equal(await count('contacts', `where full_name = 'Noa Levi'`), 1);
  const eli = await one(`select status, source_id, lead_id from contacts where id = 62`);
  assert.deepEqual(eli, { status: 'confirmed', source_id: null, lead_id: null });

  const made = Object.fromEntries((await all(`select * from contacts where id > 62`)).map((c) => [c.full_name, c]));
  const ruth = made['Ruth Gal'];
  assert.deepEqual([ruth.status, ruth.company_id, Number(ruth.lead_id), ruth.job_title, ruth.linkedin_url, Number(ruth.source_id), ruth.source_quote,
    ruth.department, ruth.verified, ruth.via_agent, iso(ruth.created_at)],
  ['suggested', 1, 107, 'VP Sales', 'https://linkedin.com/in/ruth', 7, 'Ruth Gal, VP Sales', null, false, true, '2026-11-09T00:00:00.000Z']);
  assert.deepEqual([made['Old Guy'].status, made['Old Guy'].dismiss_reason, Number(made['Old Guy'].lead_id)], ['dismissed', 'wrong_or_outdated', 108]);
  // Confirmed, but its contact was deleted since: kept as dismissed so it is not suggested again, not brought back.
  assert.deepEqual([made['Deleted Dan'].status, made['Deleted Dan'].dismiss_reason], ['dismissed', null]);

  // Who decided each suggestion, and when, is in the audit log.
  const decisions = await all(`select actor_id, entity_id, detail, created_at from audit_log where entity = 'contacts' and action = 'update' order by created_at`);
  assert.deepEqual(decisions.map((d) => [d.actor_id, d.entity_id, d.detail.split(' (')[0], iso(d.created_at)]), [
    [dana, '61', 'status | status: proposed -> confirmed', '2026-11-10T00:00:00.000Z'],
    [dana, String(made['Old Guy'].id), 'status | status: proposed -> dismissed', '2026-11-11T00:00:00.000Z'],
    [dana, String(made['Deleted Dan'].id), 'status | status: proposed -> confirmed', '2026-11-12T00:00:00.000Z'],
  ]);
});

test('company: other names, name keys, markets, one figure each, the HQ country', async () => {
  const acme = await one(`select * from companies where id = 1`);
  assert.deepEqual(acme.other_names, ['אקמה בע"מ', 'Acme Group']);
  assert.deepEqual(acme.name_keys, ['acme foods', 'אקמה', 'acme']);
  assert.deepEqual(acme.markets, {
    india: { status: 'exploring', fit: 'fit', note: 'Trade show', source_url: 'https://example.com/source/20', checked_at: '2026-10-01T00:00:00.000Z' },
    japan: { status: 'not_active', fit: 'unknown', note: null, source_url: null, checked_at: '2026-10-02T00:00:00.000Z' },
  });
  assert.deepEqual([acme.employees_min, acme.employees_max, Number(acme.revenue_usd_min), Number(acme.revenue_usd_max), acme.country, acme.notes],
    [120, 120, 5000000, 5000000, 'Israel', null]);
  assert.equal(iso(acme.updated_at), '2026-01-01T00:00:00.000Z'); // the move does not count as an edit

  const beta = await one(`select * from companies where id = 2`);
  assert.deepEqual([beta.employees_min, beta.employees_max, Number(beta.revenue_usd_min), Number(beta.revenue_usd_max), beta.country],
    [100, 200, 1000000, 2000000, 'Germany']);
  assert.equal(beta.notes, 'Old note\nEmployees (single figure before 2026-12-10): 50\nAnnual revenue USD (single figure before 2026-12-10): 9000000\n'
    + 'Country before 2026-12-10 (the HQ country "Germany" is kept): Israel');
  assert.deepEqual(beta.name_keys, ['beta']);
  assert.deepEqual(beta.markets, {});

  const gamma = await one(`select employees_min, employees_max, country, notes from companies where id = 3`);
  assert.deepEqual(gamma, { employees_min: 100, employees_max: 200, country: 'Israel', notes: null });
});

test('the three exclusion lists become one', async () => {
  assert.equal(await count('exclusions'), before8.excluded_companies + before8.shepha_exclusions + before8.do_not_contact_entries);
  const rows = await all(`select kind, name, name_key, domain, registry_number, value, company_id, contact_id, category, reason, created_by, created_at
    from exclusions order by created_at`);
  assert.deepEqual(rows.map((r) => ({ ...r, company_id: r.company_id === null ? null : Number(r.company_id), contact_id: r.contact_id === null ? null : Number(r.contact_id), created_at: iso(r.created_at) })), [
    { kind: 'shepha', name: 'Shepha Client', name_key: 'shepha client', domain: 'shepha.example', registry_number: '51-123', value: null, company_id: null, contact_id: null, category: null, reason: 'from Excel', created_by: dana, created_at: '2026-09-01T00:00:00.000Z' },
    { kind: 'company', name: 'Beta', name_key: 'beta', domain: 'beta.example', registry_number: null, value: null, company_id: 2, contact_id: null, category: 'competitor', reason: 'first', created_by: dana, created_at: '2026-10-01T00:00:00.000Z' },
    // A second entry for a company already linked keeps its name, not the link (one entry per company).
    { kind: 'company', name: 'Beta again', name_key: 'beta', domain: null, registry_number: null, value: null, company_id: null, contact_id: null, category: null, reason: 'second', created_by: dana, created_at: '2026-10-02T00:00:00.000Z' },
    { kind: 'company', name: 'Loose Ltd', name_key: 'loose', domain: 'loose.example', registry_number: null, value: null, company_id: null, contact_id: null, category: null, reason: null, created_by: null, created_at: '2026-10-03T00:00:00.000Z' },
    { kind: 'email', name: null, name_key: null, domain: null, registry_number: null, value: 'eli@acme.example', company_id: null, contact_id: 62, category: null, reason: 'asked', created_by: dana, created_at: '2026-10-05T00:00:00.000Z' },
    { kind: 'phone', name: null, name_key: null, domain: null, registry_number: null, value: '972500000000', company_id: null, contact_id: null, category: null, reason: null, created_by: null, created_at: '2026-10-06T00:00:00.000Z' },
  ]);
});

test('skipped companies move into their session; watch-list checks into their entry', async () => {
  const session = await one(`select skipped, via_agent, cards_created from search_sessions where id = 31`);
  assert.deepEqual(session.skipped, [
    { company_name: 'Old Co', website: 'https://old.example', reason: 'stale', detail: 'two years', source_url: 'https://example.com/old', at: '2026-11-01T00:00:00.000Z', via_agent: true },
    { company_name: 'Twin Co', website: null, reason: 'duplicate', detail: null, source_url: null, at: '2026-11-01T01:00:00.000Z', via_agent: true },
  ]);
  assert.equal(session.via_agent, true);
  assert.deepEqual((await one(`select skipped from search_sessions where id = 32`)).skipped, []);
  assert.equal((await all(`select skipped from search_sessions`)).reduce((n, s) => n + s.skipped.length, 0), before8.skipped_companies);

  const entries = Object.fromEntries((await all(`select id, checks from watch_list_entries`)).map((e) => [Number(e.id), e.checks]));
  assert.deepEqual(entries, {
    51: { 21: { at: '2026-11-01T00:00:00.000Z', session_id: 31 }, 22: { at: '2026-11-02T00:00:00.000Z', session_id: null } },
    52: { 21: { at: '2026-11-03T00:00:00.000Z', session_id: 31 } },
  });
  const checks = Object.values(entries).reduce((n, e) => n + Object.keys(e).length, 0);
  assert.equal(checks, before8.watch_list_checks);
});

test('tasks belong to the listed person whose name they carried', async () => {
  const tasks = Object.fromEntries((await all(`select id, assignee_id, lead_id, done from tasks`)).map((t) => [Number(t.id), [t.assignee_id, t.lead_id, t.done]]));
  assert.deepEqual(tasks, { 100: [dana, null, false], 101: [avi, null, true] });
});

test('templates keep their deal model; workflows are gone', async () => {
  const template = await one(`select default_deal_model, current_version_id from search_templates where id = 21`);
  assert.deepEqual([template.default_deal_model, Number(template.current_version_id)], ['commission', 23]);
});

test('the move itself is not audited; auditing, marks and the rules are back on afterwards', async () => {
  // Only the old row and the three suggestion decisions were added.
  assert.equal(await count('audit_log'), before8.auditLog + 3);
  const disabled = await all(`select c.relname, t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal and t.tgenabled = 'D'`);
  assert.deepEqual(disabled, []);
  const lead = await one(`insert into leads (company_id, target_country, need_type, business_need, status) values (2, 'India', 'other', 'After', 'open') returning id, stage`);
  assert.equal(lead.stage, 'approach');
  assert.equal(await count('audit_log', `where entity = 'leads' and entity_id = '${lead.id}'`), 1);
  const touched = await one(`update companies set notes = 'touched' where id = 3 returning updated_at > '2026-06-01' as touched`);
  assert.equal(touched.touched, true);
  await assert.rejects(db.query(`update meetings set title = 'Again' where id = 98`), /cannot be changed/);
});

test('a task whose assignee is not exactly one listed person stops the migration', async () => {
  const other = await createDatabase({ stopBefore: '20261209000008' });
  await other.query(`insert into profiles (email, display_name) values ('a@example.com', 'Dana'), ('b@example.com', 'Dana'), ('c@example.com', 'Avi')`);
  await other.query(`insert into tasks (description, assignee) values ('One', 'Dana'), ('Two', 'Somebody'), ('Three', 'Avi')`);
  await assert.rejects(applyMigration(other, SIMPLIFY), /not exactly one listed person: Dana, Somebody/);
});

test('migration 9 on the moved data: activities keep their company, other names are cleaned, known companies get their exclusion', async () => {
  assert.equal(await count('activities', 'where company_id is null'), 0);
  // Rows written before migration 9 (its triggers are not there yet): repeated other names, and a company an exclusion names.
  await db.query(`update companies set other_names = '{"Gamma","Gamma Labs","gamma labs",""}' where id = 3`);
  const loose = (await one(`insert into companies (id, name, industry, website) values (4, 'Loose', 'Tech', 'http://loose.example') returning id`)).id;
  const audits = await count('audit_log');
  const updatedAt = (await one(`select updated_at from companies where id = 3`)).updated_at;
  await applyMigration(db, CORRECTIONS);

  const column = await one(`select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'activities' and column_name = 'company_id'`);
  assert.equal(column.is_nullable, 'NO');
  const gamma = await one(`select other_names, name_keys, updated_at from companies where id = 3`);
  assert.deepEqual([gamma.other_names, gamma.name_keys], [['Gamma Labs'], ['gamma', 'gamma labs']]);
  assert.deepEqual(gamma.updated_at, updatedAt);
  assert.equal(Number((await one(`select company_id from exclusions where name = 'Loose Ltd'`)).company_id), loose);
  // Beta already had its entry, so its second entry stays unlinked.
  assert.equal((await one(`select company_id from exclusions where name = 'Beta again'`)).company_id, null);
  // The clean-up is not history.
  assert.equal(await count('audit_log'), audits);
});
