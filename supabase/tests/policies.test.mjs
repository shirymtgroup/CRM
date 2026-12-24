// The access specification: who may read and write each table directly, through the API, without a gate function.
// Every table x caller x action is one cell of MATRIX below and is checked against the database. Everything else a
// person or an agent does goes through the gate functions (their own tests: gates, research, outreach, meetings,
// agent). The generic checks after the matrix fail when a new table, policy or function breaks the rules of the design
// (docs/REWRITE_PLAN.md section 3 "Security model"): a new SECURITY DEFINER function fails until it is justified in
// DEFINER_FUNCTIONS.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember } from './helpers.mjs';

// Callers, in column order:
//   signed out   - no token (role anon)
//   stranger     - signed in with Google, not on the allow-list (cannot happen through sign-in, which refuses them,
//                  but a token for a removed person behaves the same)
//   person       - on the allow-list, through the app or any tool
//   agent        - that person's own Claude (token with client_id): reads, and adds only through gates
// Actions per cell: S select, I insert, U update, D delete; '-' = refused (an error, or no row seen or changed).
const CALLERS = ['signedOut', 'stranger', 'person', 'agent'];
const MATRIX = {
  //                          signed out  stranger  person  agent
  activities:               ['----',      '----',   'SIUD', 'S---'], // notes from agents: add_note
  audit_log:                ['----',      '----',   'S---', 'S---'], // written by the audit trigger only
  call_preps:               ['----',      '----',   'SIUD', 'S---'], // written in the call tool, by people
  call_tools:               ['----',      '----',   'SI--', 'S---'], // a new version replaces the one before
  companies:                ['----',      '----',   'SIUD', 'S---'], // agents: submit_lead
  contacts:                 ['----',      '----',   'SIUD', 'S---'], // agents: suggest_contact
  drafts:                   ['----',      '----',   'S---', 'S---'], // create_draft, update_draft, approve_draft, ...
  evidence_facts:           ['----',      '----',   'S---', 'S---'], // submit_lead
  evidence_sources:         ['----',      '----',   'S---', 'S---'], // submit_lead, suggest_contact, watch lists
  exclusions:               ['----',      '----',   'S-U-', 'S---'], // exclude_company, add_do_not_contact, ...; a person edits the category
  leads:                    ['----',      '----',   'SIUD', 'S---'], // agents: submit_lead; decisions: decide_lead, ...
  meetings:                 ['----',      '----',   'S---', 'S---'], // schedule_meeting, change_meeting, cancel_meeting, complete_meeting
  message_templates:        ['----',      '----',   'S--D', 'S---'], // save_message_template
  offerings:                ['----',      '----',   'SIUD', 'S---'],
  profiles:                 ['----',      '----',   'SIUD', 'S---'], // the allow-list (docs/OPERATIONS.md)
  search_sessions:          ['----',      '----',   'S---', 'S---'], // start_search_session, submit_lead, finish_search_session, ...
  search_template_versions: ['----',      '----',   'S---', 'S---'], // save_search_template
  search_templates:         ['----',      '----',   'S--D', 'S---'], // save_search_template, set_search_template_status
  settings:                 ['----',      '----',   'S---', 'S---'], // save_outreach_settings
  tasks:                    ['----',      '----',   'SIUD', 'S---'], // agents: create_task
  watch_list_entries:       ['----',      '----',   'S--D', 'S---'], // import_watch_list, add_watch_list_rows, mark_watch_list_checked, ...
  watch_lists:              ['----',      '----',   'S-UD', 'S---'], // import_watch_list
};

// SECURITY DEFINER functions run as the owner, past the policies. Each one is here with the reason; every public one
// starts by checking the caller (private.require_person or private.is_member).
const DEFINER_FUNCTIONS = {
  'private.is_member': 'reads profiles for the policies themselves (a policy cannot read a table it protects)',
  'private.audit_row': 'the audit trigger writes audit_log, which nobody may write directly',
  'private.handle_new_user': 'the sign-in trigger on auth.users links the allow-list entry',
  'private.link_company_exclusion': 'a new or renamed company links its exclusion entry, which its writer may not update',
  'private.exclude_company': 'decide_lead, close_lead and set_lead_step add the company to the exclusion list',
  'public.check_company': 'an agent asks about SHEPHA\'s list, which it may not read',
  'public.start_search_session': 'sessions have no direct write policy',
  'public.submit_lead': 'an agent\'s findings: leads, companies, evidence, sessions',
  'public.record_skipped_company': 'sessions have no direct write policy',
  'public.next_watch_list_entries': 'sessions have no direct write policy',
  'public.mark_watch_list_checked': 'watch-list entries and sessions have no direct write policy',
  'public.finish_search_session': 'sessions have no direct write policy',
  'public.suggest_contact': 'an agent has no insert policy on contacts',
  'public.add_note': 'an agent has no insert policy on activities',
  'public.save_company_brief': 'an agent has no update policy on companies; it may write the brief',
  'public.create_task': 'an agent has no insert policy on tasks',
  'public.create_draft': 'drafts have no direct write policy',
  'public.update_draft': 'drafts have no direct write policy',
  'public.approve_draft': 'drafts have no direct write policy',
  'public.reject_draft': 'drafts have no direct write policy',
  'public.mark_draft_sent': 'drafts have no direct write policy',
  'public.approve_and_mark_draft_sent': 'drafts have no direct write policy',
  'public.log_sent_message': 'drafts have no direct write policy',
  'public.add_do_not_contact': 'exclusions have no direct insert policy',
  'public.remove_do_not_contact': 'exclusions have no direct delete policy',
  'public.opt_out_contact': 'exclusions and drafts have no direct write policy',
  'public.save_outreach_settings': 'settings have no direct write policy',
  'public.save_message_template': 'message templates have no direct insert or update policy',
  'public.schedule_meeting': 'meetings have no direct write policy',
  'public.change_meeting': 'meetings have no direct write policy',
  'public.cancel_meeting': 'meetings have no direct write policy',
  'public.complete_meeting': 'meetings have no direct write policy',
  'public.save_search_template': 'templates and versions have no direct insert or update policy',
  'public.set_search_template_status': 'templates have no direct update policy',
  'public.import_watch_list': 'watch lists and entries have no direct insert policy',
  'public.add_watch_list_rows': 'watch-list entries have no direct insert policy',
  'public.agent_save_search_template': 'template versions have no direct insert policy; an agent may add one',
  'public.send_watch_list_entries_to_review': 'watch-list entries and evidence sources have no direct write policy',
  'public.exclude_company': 'exclusions have no direct insert policy',
  'public.remove_exclusion': 'exclusions have no direct delete policy',
  'public.replace_shepha_list': 'exclusions have no direct insert or delete policy',
  'private.call_prep_follows_meeting': 'a trigger: the preparation follows its meeting whoever changed the meeting',
};

// Tables without the audit trigger, and why. Every other table is audited (plan section 3: "who did what").
const NOT_AUDITED = {
  activities: 'the timeline is itself the record of what happened',
  audit_log: 'the audit log itself',
  evidence_facts: 'written once by submit_lead, never changed; the lead it belongs to is audited',
  evidence_sources: 'written once with its first finding, never changed',
  watch_list_entries: 'bulk imports of thousands of rows; the watch list and the leads sent to review are audited',
};

// Tables where row level security is forced on the owner too. None: the SECURITY DEFINER gates write as the owner.
const FORCED_RLS = [];

let db;
let owner;
let rows;

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  const spareProfile = (await db.query(`insert into profiles (email, display_name) values ('spare@example.com', 'Spare') returning id`)).rows[0].id;
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const id = async (sql, params) => (await one(sql, params)).id;
  const company = await id(`insert into companies (name, industry, country) values ('Acme', 'Food', 'Israel') returning id`);
  const spareCompany = await id(`insert into companies (name, industry) values ('Spare Co', 'Food') returning id`);
  const template = await id(`insert into search_templates (code, name) values ('SH1', 'India') returning id`);
  const version = await id(
    `insert into search_template_versions (search_template_id, version, target_countries, need_types, accept_rule, false_positives,
       proposed_service, change_note) values ($1, 1, '["India"]', '[]', 'rule', '[]', 'svc', 'Initial version') returning id`, [template]);
  const spareTemplate = await id(`insert into search_templates (code, name) values ('SP1', 'Spare') returning id`);
  const source = await id(`insert into evidence_sources (url, kind) values ('https://example.com/a', 'web') returning id`);
  const lead = await id(`insert into leads (company_id, origin, target_country, need_type, business_need, status, deal_model)
    values ($1, 'manual', 'India', 'other', 'Open lead', 'open', 'retainer') returning id`, [company]);
  const spareLead = await id(`insert into leads (company_id, origin, target_country, need_type, business_need, status)
    values ($1, 'manual', 'India', 'other', 'Spare lead', 'needs_review') returning id`, [company]);
  const contact = await id(`insert into contacts (company_id, full_name, department) values ($1, 'Dana', 'sales') returning id`, [company]);
  const spareContact = await id(`insert into contacts (company_id, full_name, department) values ($1, 'Spare', 'sales') returning id`, [company]);
  const activity = await id(`insert into activities (company_id, channel, direction, summary, occurred_at) values ($1, 'note', 'internal', 'n', now()) returning id`, [company]);
  const draft = await id(`insert into drafts (kind, company_id, language, content, created_by) values ('first_approach', $1, 'en', 'Hello', $2) returning id`, [company, owner]);
  const fact = await id(`insert into evidence_facts (company_id, field, value, source_id) values ($1, 'employees', '10', $2) returning id`, [company, source]);
  const exclusion = await id(`insert into exclusions (kind, name, name_key, reason) values ('company', 'Bad', 'bad', 'r') returning id`);
  const meeting = await id(`insert into meetings (company_id, title, scheduled_at) values ($1, 'Intro', now()) returning id`, [company]);
  const messageTemplate = (await one(`select id from message_templates order by id limit 1`))?.id
    ?? await id(`insert into message_templates (kind, language, name, body) values ('approach_followup', 'he', 'n', 'b') returning id`);
  await db.query(`insert into offerings (code, line, name_en, name_he, status, sort) values ('GL-90', 'GL', 'Spare', 'Spare', 'ready', 90)`);
  const session = await id(`insert into search_sessions (search_template_id, search_template_version_id, batch_size) values ($1, $2, 10) returning id`, [template, version]);
  await db.query(`insert into settings (key, value) values ('matrix_key', 'v') on conflict do nothing`);
  const task = await id(`insert into tasks (description, assignee_id) values ('Call', $1) returning id`, [owner]);
  const list = await id(`insert into watch_lists (name) values ('Exhibitors') returning id`);
  const spareList = await id(`insert into watch_lists (name) values ('Spare list') returning id`);
  const entry = await id(`insert into watch_list_entries (watch_list_id, name, name_key) values ($1, 'Listed', 'listed') returning id`, [list]);
  const callTool = await id(`insert into call_tools (file_name, html) values ('tool.html', '<!doctype html>') returning id`);
  const callPrep = await id(`insert into call_preps (company_id) values ($1) returning id`, [company]);
  const audit = await id(`select id from audit_log order by id limit 1`);

  // Per table: the row a write targets (one without dependents for a delete), the column an update sets to itself, and
  // a row an insert would add (valid, so a refusal is the policy and not a constraint).
  rows = {
    activities: { key: 'id', update: activity, remove: activity, column: 'summary',
      insert: [`(company_id, channel, direction, summary, occurred_at) values ($1, 'note', 'internal', 'x', now())`, [company]] },
    audit_log: { key: 'id', update: audit, remove: audit, column: 'action', insert: [`(action, entity) values ('insert', 'x')`, []] },
    call_preps: { key: 'id', update: callPrep, remove: callPrep, column: 'state', insert: [`(company_id) values ($1)`, [company]] },
    call_tools: { key: 'id', update: callTool, remove: callTool, column: 'file_name', insert: [`(file_name, html) values ('a.html', 'x')`, []] },
    companies: { key: 'id', update: company, remove: spareCompany, column: 'name', insert: [`(name, industry) values ('Matrix Co', 'Food')`, []] },
    contacts: { key: 'id', update: contact, remove: spareContact, column: 'full_name',
      insert: [`(company_id, full_name, department) values ($1, 'Matrix Person', 'sales')`, [company]] },
    drafts: { key: 'id', update: draft, remove: draft, column: 'content',
      insert: [`(kind, company_id, language, content, created_by) values ('first_approach', $1, 'en', 'Hi', $2)`, [company, owner]] },
    evidence_facts: { key: 'id', update: fact, remove: fact, column: 'value',
      insert: [`(company_id, field, value, source_id) values ($1, 'revenue', '5', $2)`, [company, source]] },
    evidence_sources: { key: 'id', update: source, remove: source, column: 'title',
      insert: [`(url, kind) values ('https://example.com/matrix', 'web')`, []] },
    exclusions: { key: 'id', update: exclusion, remove: exclusion, column: 'reason',
      insert: [`(kind, name, name_key) values ('company', 'Matrix Ex', 'matrix ex')`, []] },
    leads: { key: 'id', update: lead, remove: spareLead, column: 'business_need',
      insert: [`(company_id, origin, target_country, need_type, business_need, status) values ($1, 'manual', 'India', 'other', 'Matrix lead', 'needs_review')`, [company]] },
    meetings: { key: 'id', update: meeting, remove: meeting, column: 'title',
      insert: [`(company_id, title, scheduled_at) values ($1, 'M', now())`, [company]] },
    message_templates: { key: 'id', update: messageTemplate, remove: messageTemplate, column: 'name',
      insert: [`(kind, language, name, body) values ('approach_followup', 'en', 'n', 'b')`, []] },
    offerings: { key: 'code', update: 'GL-90', remove: 'GL-90', column: 'name_en',
      insert: [`(code, line, name_en, name_he, status, sort) values ('GL-91', 'GL', 'n', 'n', 'ready', 91)`, []] },
    profiles: { key: 'id', update: spareProfile, remove: spareProfile, column: 'display_name',
      insert: [`(email, display_name) values ('matrix@example.com', 'Matrix')`, []] },
    search_sessions: { key: 'id', update: session, remove: session, column: 'summary',
      insert: [`(search_template_id, search_template_version_id, batch_size) values ($1, $2, 10)`, [template, version]] },
    search_template_versions: { key: 'id', update: version, remove: version, column: 'accept_rule',
      insert: [`(search_template_id, version, target_countries, need_types, accept_rule, false_positives, proposed_service, change_note)
        values ($1, 2, '["India"]', '[]', 'r', '[]', 's', 'n')`, [template]] },
    search_templates: { key: 'id', update: template, remove: spareTemplate, column: 'name', insert: [`(code, name) values ('MX1', 'Matrix')`, []] },
    settings: { key: 'key', update: 'matrix_key', remove: 'matrix_key', column: 'value', insert: [`(key, value) values ('matrix_new', 'v')`, []] },
    tasks: { key: 'id', update: task, remove: task, column: 'description', insert: [`(description, assignee_id) values ('Matrix task', $1)`, [owner]] },
    watch_list_entries: { key: 'id', update: entry, remove: entry, column: 'name',
      insert: [`(watch_list_id, name, name_key) values ($1, 'Matrix entry', 'matrix entry')`, [list]] },
    watch_lists: { key: 'id', update: list, remove: spareList, column: 'name', insert: [`(name) values ('Matrix list')`, []] },
  };
});

const claimsOf = (caller) => ({
  signedOut: null,
  stranger: { sub: '00000000-0000-0000-0000-00000000dead', role: 'authenticated' },
  person: { sub: owner, role: 'authenticated' },
  agent: { sub: owner, role: 'authenticated', client_id: 'test-mcp-client' },
})[caller];

// Runs one statement as the caller inside a transaction that is always rolled back, so every cell starts from the
// same rows. Returns the result or the error.
async function attempt(caller, sql, params) {
  const claims = claimsOf(caller);
  await db.exec('begin');
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : '']);
    await db.exec(`set local role ${claims ? 'authenticated' : 'anon'}`);
    return await db.query(sql, params);
  } catch (error) {
    return error;
  } finally {
    await db.exec('rollback');
  }
}

const REFUSAL = /row-level security|permission denied/;

async function check(table, caller, action, allowed) {
  const spec = rows[table];
  const where = `where ${spec.key} = $1`;
  const label = `${caller} ${action} on ${table} should be ${allowed ? 'allowed' : 'refused'}`;
  let result;
  switch (action) {
    case 'S':
      result = await attempt(caller, `select count(*)::int as n from public.${table}`, []);
      if (allowed) assert.ok(!(result instanceof Error) && result.rows[0].n > 0, `${label}: ${result.message ?? 'no rows'}`);
      else assert.ok(result instanceof Error ? REFUSAL.test(result.message) : result.rows[0].n === 0, `${label}: ${result.message ?? 'rows seen'}`);
      return;
    case 'I':
      result = await attempt(caller, `insert into public.${table} ${spec.insert[0]}`, spec.insert[1]);
      if (allowed) assert.ok(!(result instanceof Error), `${label}: ${result.message}`);
      else assert.ok(result instanceof Error && REFUSAL.test(result.message), `${label}: ${result.message ?? 'inserted'}`);
      return;
    case 'U':
      result = await attempt(caller, `update public.${table} set ${spec.column} = ${spec.column} ${where}`, [spec.update]);
      break;
    case 'D':
      result = await attempt(caller, `delete from public.${table} ${where}`, [spec.remove]);
      break;
  }
  if (allowed) assert.ok(!(result instanceof Error) && result.affectedRows === 1, `${label}: ${result.message ?? `${result.affectedRows} rows`}`);
  else assert.ok(result instanceof Error ? REFUSAL.test(result.message) : result.affectedRows === 0, `${label}: ${result.message ?? `${result.affectedRows} rows`}`);
}

test('the matrix names every table of the public schema, and only those', async () => {
  const { rows: tables } = await db.query(`select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`);
  assert.deepEqual(tables.map((r) => r.relname), Object.keys(MATRIX).sort());
});

for (const [table, cells] of Object.entries(MATRIX)) {
  test(`access matrix: ${table}`, async () => {
    for (const [index, caller] of CALLERS.entries()) {
      const cell = cells[index];
      for (const [position, action] of ['S', 'I', 'U', 'D'].entries()) {
        await check(table, caller, action, cell[position] === action);
      }
    }
  });
}

test('every table has row level security; none is forced (the definer gates write as the owner)', async () => {
  const { rows: tables } = await db.query(`
    select c.relname, c.relrowsecurity, c.relforcerowsecurity from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`);
  for (const row of tables) assert.equal(row.relrowsecurity, true, `${row.relname} has no row level security`);
  assert.deepEqual(tables.filter((r) => r.relforcerowsecurity).map((r) => r.relname), FORCED_RLS);
});

test('no policy is for anon or public, and the signed-out role holds no table privilege', async () => {
  const { rows: policies } = await db.query(`select tablename, policyname, roles::text[] as roles from pg_policies where schemaname = 'public'`);
  for (const p of policies) assert.deepEqual(p.roles, ['authenticated'], `${p.tablename}.${p.policyname}`);
  const { rows: grants } = await db.query(`
    select c.relname, r.rolname from pg_class c cross join (values ('anon'), ('public')) r(rolname)
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
      and (case when r.rolname = 'public' then exists (select 1 from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a where a.grantee = 0)
                else has_table_privilege('anon', c.oid, 'select, insert, update, delete') end)`);
  assert.deepEqual(grants, []);
});

test('policies call auth and private functions once per statement, and each action has one permissive policy', async () => {
  const { rows: policies } = await db.query(`select tablename, policyname, permissive, cmd, coalesce(qual, '') || ' ' || coalesce(with_check, '') as body from pg_policies where schemaname = 'public'`);
  for (const p of policies) {
    // A bare call is evaluated for every row; wrapped in a scalar sub-select it is evaluated once (performance advisor).
    assert.ok(!/(?<!SELECT )\b(auth|private)\.\w+\(/.test(p.body), `${p.tablename}.${p.policyname}: ${p.body}`);
  }
  const seen = {};
  for (const p of policies.filter((x) => x.permissive === 'PERMISSIVE')) {
    const key = `${p.tablename} ${p.cmd}`;
    assert.ok(!seen[key], `${key} has two permissive policies: ${seen[key]}, ${p.policyname}`);
    seen[key] = p.policyname;
  }
});

test('every view reads with the rights of its caller', async () => {
  const { rows } = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'v'
    and not coalesce(reloptions, '{}') && array['security_invoker=true', 'security_invoker=on']`);
  assert.deepEqual(rows.map((r) => r.relname), []);
});

test('every function has a fixed search path and is closed to signed-out callers', async () => {
  const { rows: functions } = await db.query(`
    select n.nspname || '.' || p.proname as name, p.proconfig, has_function_privilege('anon', p.oid, 'execute') as anon,
           exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) as public
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private')`);
  assert.ok(functions.length > 50);
  for (const f of functions) {
    assert.ok((f.proconfig ?? []).some((c) => c.startsWith('search_path=')), `${f.name} has no search_path`);
    assert.equal(f.anon, false, `${f.name} is executable by anon`);
    assert.equal(f.public, false, `${f.name} is executable by public`);
  }
});

test('every SECURITY DEFINER function is on the list, with its reason', async () => {
  const { rows: definers } = await db.query(`
    select n.nspname || '.' || p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosecdef order by 1`);
  assert.deepEqual(definers.map((r) => r.name), Object.keys(DEFINER_FUNCTIONS).sort());
  for (const reason of Object.values(DEFINER_FUNCTIONS)) assert.ok(reason.length > 10);
});

test('every table is audited except the ones listed, with their reason', async () => {
  const { rows: tables } = await db.query(`
    select c.relname, exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'audit'
      and t.tgfoid = 'private.audit_row'::regproc) as audited
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`);
  assert.deepEqual(tables.filter((r) => !r.audited).map((r) => r.relname), Object.keys(NOT_AUDITED).sort());
});

test('every foreign key has an index that starts with its columns', async () => {
  const { rows: missing } = await db.query(`
    select c.conrelid::regclass::text as tbl, c.conname from pg_constraint c
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid
        and array_to_string((i.indkey::int2[])[0:cardinality(c.conkey) - 1], ',') = array_to_string(c.conkey, ','))`);
  assert.deepEqual(missing, []);
});
