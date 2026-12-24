import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';

let db;
let owner;
let ids;

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  // Fixture rows written as the database owner (no policies apply).
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0].id;
  const company = await one(`insert into companies (name, industry) values ('Acme', 'Food') returning id`);
  const template = await one(`insert into search_templates (code, name) values ('SH1', 'India') returning id`);
  const version = await one(
    `insert into search_template_versions (search_template_id, version, target_countries, need_types, accept_rule,
       false_positives, proposed_service, change_note) values ($1, 1, '["India"]', '[]', 'rule', '[]', 'svc', 'first') returning id`, [template]);
  const source = await one(`insert into evidence_sources (url, kind) values ('https://example.com/a', 'web') returning id`);
  const lead = await one(
    `insert into leads (company_id, origin, relationship_role, target_country, need_type, business_need, evidence_source_id,
       evidence_date, evidence_quote, status) values ($1, 'research', 'client', 'India', 'sourcing', 'need', $2, '2026-12-01', 'quote', 'needs_review') returning id`,
    [company, source]);
  const openLead = await one(
    `insert into leads (company_id, origin, target_country, need_type, business_need, status, deal_model)
     values ($1, 'manual', 'India', 'other', 'Open lead', 'open', 'retainer') returning id`, [company]);
  const draft = await one(
    `insert into drafts (kind, company_id, language, content, created_by) values ('first_approach', $1, 'en', 'Hello', $2) returning id`, [company, owner]);
  const list = await one(`insert into watch_lists (name) values ('Exhibitors') returning id`);
  const entry = await one(`insert into watch_list_entries (watch_list_id, name, name_key) values ($1, 'Listed', 'listed') returning id`, [list]);
  await db.query(`insert into settings (key, value) values ('k', 'v')`);
  await db.query(`insert into exclusions (kind, name, name_key) values ('company', 'Bad', 'bad')`);
  ids = { company, template, version, source, lead, openLead, draft, list, entry };
});

const count = async (table) => Number((await db.query(`select count(*) as n from ${table}`)).rows[0].n);
const denied = (promise) => assert.rejects(promise, /row-level security|permission denied/);

test('the model has its 22 tables, each with row level security and at least one policy', async () => {
  const { rows } = await db.query(`
    select c.relname, c.relrowsecurity, (select count(*) from pg_policy p where p.polrelid = c.oid) as policies
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' order by c.relname`);
  assert.deepEqual(rows.map((r) => r.relname), ['activities', 'audit_log', 'call_preps', 'call_tools', 'companies', 'contacts', 'drafts', 'evidence_facts',
    'evidence_sources', 'exclusions', 'leads', 'meetings', 'message_templates', 'offerings', 'profiles', 'search_sessions',
    'search_template_versions', 'search_templates', 'settings', 'tasks', 'watch_list_entries', 'watch_lists']);
  for (const row of rows) {
    assert.equal(row.relrowsecurity, true, `${row.relname} has no row level security`);
    assert.ok(Number(row.policies) > 0, `${row.relname} has no policies`);
  }
});

test('every function is fixed to an empty search path', async () => {
  const { rows } = await db.query(`
    select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and not coalesce(p.proconfig @> array['search_path=""'], false)`);
  assert.deepEqual(rows, []);
});

test('the changed tables are audited, and agent rows are marked', async () => {
  const { rows } = await db.query(`
    select c.relname, t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
    where t.tgname in ('audit', 'mark_via_agent') and c.relname in ('leads', 'exclusions', 'contacts') order by 1, 2`);
  assert.deepEqual(rows.map((r) => `${r.relname}.${r.tgname}`),
    ['contacts.audit', 'contacts.mark_via_agent', 'exclusions.audit', 'leads.audit', 'leads.mark_via_agent']);
});

test('a signed-out request reads nothing', async () => {
  await asRequest(db, null, async () => {
    for (const table of ['companies', 'contacts', 'leads', 'exclusions', 'profiles', 'settings']) {
      await denied(db.query(`select * from ${table}`));
    }
  });
});

test('a signed-in account that is not a member reads nothing and writes nothing', async () => {
  const stranger = person('00000000-0000-0000-0000-00000000dead');
  await asRequest(db, stranger, async () => {
    assert.equal(await count('companies'), 0);
    assert.equal(await count('leads'), 0);
    assert.equal(await count('profiles'), 0);
    await denied(db.query(`insert into companies (name, industry) values ('X', 'Y')`));
    await denied(db.query(`insert into exclusions (kind, value) values ('email', 'x@y.example')`));
  });
});

test('sign-in is refused for an e-mail that is not on the allow-list', async () => {
  await assert.rejects(db.query(`insert into auth.users (email) values ('intruder@example.com')`), /allow-list/);
});

test('first sign-in gives the profile the account id, and references follow (task assignees too)', async () => {
  await db.query(`insert into profiles (email, display_name) values ('second@example.com', 'Second')`);
  const before = (await db.query(`select id from profiles where email = 'second@example.com'`)).rows[0].id;
  await db.query(`update companies set outreach_owner_id = $1 where id = $2`, [before, ids.company]);
  const task = (await db.query(`insert into tasks (description, assignee_id) values ('Follow', $1) returning id`, [before])).rows[0].id;
  const { rows } = await db.query(`insert into auth.users (email) values ('Second@Example.com') returning id`);
  const company = (await db.query(`select outreach_owner_id from companies where id = $1`, [ids.company])).rows[0];
  assert.equal(company.outreach_owner_id, rows[0].id);
  assert.equal((await db.query(`select assignee_id from tasks where id = $1`, [task])).rows[0].assignee_id, rows[0].id);
  assert.notEqual(before, rows[0].id);
});

test('a person reads and changes the CRM', async () => {
  await asRequest(db, person(owner), async () => {
    assert.equal(await count('companies'), 1);
    await db.query(`update leads set status = 'rejected', decided_by = $1, decided_at = now() where id = $2`, [owner, ids.lead]);
    // Drafts and do-not-contact addresses change only through the outreach functions (outreach.test.mjs).
    assert.equal((await db.query(`update drafts set status = 'approved' where id = $1`, [ids.draft])).affectedRows, 0);
    await denied(db.query(`insert into drafts (kind, company_id, language, content) values ('first_approach', $1, 'en', 'Hi')`, [ids.company]));
    assert.equal((await db.query(`delete from drafts`)).affectedRows, 0);
    await db.query(`update settings set value = 'w' where key = 'k'`);
    await denied(db.query(`insert into exclusions (kind, value, reason) values ('email', 'no@acme.example', 'asked')`));
    assert.equal((await db.query(`select (add_do_not_contact('email', ' No@Acme.example ', 'asked')).value`)).rows[0].value, 'no@acme.example');
    await db.query(`update companies set other_names = '{"אקמה"}', markets = '{"india": {"status": "exploring", "fit": "fit"}}' where id = $1`, [ids.company]);
  });
  await db.query(`update leads set status = 'needs_review', decided_by = null, decided_at = null where id = $1`, [ids.lead]);
});

test('a person cannot rewrite history: audit log and template versions', async () => {
  await asRequest(db, person(owner), async () => {
    assert.ok((await count('audit_log')) > 0);
    await denied(db.query(`insert into audit_log (action, entity) values ('x', 'y')`));
    assert.equal((await db.query(`update audit_log set action = 'x'`)).affectedRows, 0);
    assert.equal((await db.query(`delete from audit_log`)).affectedRows, 0);
    assert.equal((await db.query(`update search_template_versions set accept_rule = 'changed'`)).affectedRows, 0);
  });
});

test('an agent reads the whole CRM, contact details included', async () => {
  await db.query(`insert into contacts (company_id, full_name, department, email) values ($1, 'Dana', 'sales', 'dana@acme.example')`, [ids.company]);
  await asRequest(db, agent(owner), async () => {
    const { rows } = await db.query(`select email from contacts`);
    assert.equal(rows[0].email, 'dana@acme.example');
    assert.equal(await count('leads'), 2);
    assert.ok((await count('exclusions')) >= 1);
  });
});

test('an agent adds and proposes, and its rows are marked', async () => {
  // Sessions and watch-list checks are written only by the session gates (research.test.mjs, migration 14).
  const session = (await db.query(
    `insert into search_sessions (search_template_id, search_template_version_id, batch_size, requested_by) values ($1, $2, 10, $3) returning id`,
    [ids.template, ids.version, owner])).rows[0];
  await db.query(`update search_sessions set via_agent = true where id = $1`, [session.id]);
  await asRequest(db, agent(owner), async () => {
    await denied(db.query(
      `insert into search_sessions (search_template_id, search_template_version_id, batch_size, requested_by) values ($1, $2, 10, $3)`,
      [ids.template, ids.version, owner]));
    // Companies, sources and leads arrive only through submit_lead (research.test.mjs); people, notes and tasks through
    // their gates (migration 13, agent.test.mjs).
    const company = { id: ids.company };
    const lead = { id: ids.lead };
    assert.equal((await db.query(`update search_sessions set skipped = skipped || '[{"company_name": "Old", "reason": "stale"}]' where id = $1`,
      [session.id])).affectedRows, 0);
    const contact = (await db.query(
      `select via_agent from suggest_contact(jsonb_build_object('company_id', $1::bigint, 'lead_id', $2::bigint, 'full_name', 'Noa',
         'job_title', 'CEO', 'source_url', 'https://example.com/b', 'quote', 'Noa, CEO'))`, [company.id, lead.id])).rows[0];
    assert.equal(contact.via_agent, true);
    assert.equal((await db.query(`update watch_list_entries set checks = jsonb_build_object($1::text, jsonb_build_object('at', now(), 'session_id', $2::bigint)) where id = $3`,
      [ids.template, session.id, ids.entry])).affectedRows, 0);
    // An agent drafts only through create_draft (outreach.test.mjs).
    await denied(db.query(`insert into drafts (kind, company_id, lead_id, language, content) values ('first_approach', $1, $2, 'en', 'Hi')`, [company.id, lead.id]));
    await db.query(`select add_note($1, 'note')`, [company.id]);
    await db.query(`select create_task('Propose: move to meeting stage', $1, null, $2)`, [owner, company.id]);
    assert.equal((await db.query(`update search_sessions set status = 'finished', finished_at = now(), cards_created = 1 where id = $1`,
      [session.id])).affectedRows, 0);
  });
  const row = (await db.query(`select skipped, status from search_sessions where id = $1`, [session.id])).rows[0];
  assert.deepEqual(row, { skipped: [], status: 'open' });
  assert.deepEqual((await db.query(`select checks from watch_list_entries where id = $1`, [ids.entry])).rows[0].checks, {});
  const logged = (await db.query(`select via_agent, actor_id from audit_log where entity = 'contacts' and action = 'insert' order by id desc limit 1`)).rows[0];
  assert.equal(logged.via_agent, true);
  assert.equal(logged.actor_id, owner);
});

test('an agent cannot decide, approve, send, move, confirm, exclude, delete or change settings', async () => {
  const suggested = (await db.query(`select id from contacts where status = 'suggested' limit 1`)).rows[0].id;
  await asRequest(db, agent(owner), async () => {
    const none = async (sql, params) => assert.equal((await db.query(sql, params)).affectedRows, 0, sql);
    await none(`update leads set status = 'open' where id = $1`, [ids.lead]);
    await none(`update leads set status = 'rejected' where id = $1`, [ids.lead]);
    await none(`update leads set stage = 'quote', status = 'won' where id = $1`, [ids.openLead]);
    await none(`update drafts set status = 'approved' where id = $1`, [ids.draft]);
    await none(`update drafts set status = 'sent', sent_at = now() where id = $1`, [ids.draft]);
    await none(`update drafts set content = 'changed' where id = $1`, [ids.draft]);
    await none(`update companies set is_client = true where id = $1`, [ids.company]);
    await none(`update companies set markets = '{}' where id = $1`, [ids.company]);
    await none(`update contacts set status = 'confirmed', department = 'sales' where id = $1`, [suggested]);
    await none(`update settings set value = 'x' where key = 'k'`);
    await none(`update search_templates set status = 'active' where id = $1`, [ids.template]);
    await none(`update contacts set email = 'x@x.example'`);
    await none(`update profiles set display_name = 'x'`);
    await none(`update exclusions set reason = 'x'`);
    for (const table of ['companies', 'contacts', 'leads', 'drafts', 'exclusions', 'tasks', 'search_templates', 'profiles', 'watch_list_entries']) {
      await none(`delete from ${table}`);
    }
    // Watch-list entries: not even checks directly (mark_watch_list_checked records them; migration 14).
    await none(`update watch_list_entries set name = 'Renamed' where id = $1`, [ids.entry]);
    await none(`update watch_list_entries set checks = '{}' where id = $1`, [ids.entry]);
    const lead = (extra, values) => db.query(
      `insert into leads (company_id, origin, relationship_role, target_country, need_type, business_need, evidence_source_id, evidence_date, evidence_quote, status${extra})
       values ($1, 'research', 'client', 'Japan', 'sourcing', 'need', $2, '2026-12-03', 'q', ${values})`, [ids.company, ids.source]);
    await denied(lead('', `'open'`));
    await denied(lead('', `'rejected'`));
    await denied(lead(', decided_at', `'needs_review', now()`));
    await denied(lead(', stage', `'needs_review', 'approach'`));
    await denied(lead(', evidence_check', `'needs_review', 'confirmed'`));
    await denied(db.query(`insert into leads (company_id, origin, target_country, need_type, business_need, status) values ($1, 'manual', 'Japan', 'other', 'n', 'needs_review')`, [ids.company]));
    await denied(db.query(`insert into drafts (kind, company_id, language, content, status) values ('first_approach', $1, 'en', 'Hi', 'approved')`, [ids.company]));
    await denied(db.query(`insert into drafts (kind, company_id, language, content, status, sent_at) values ('first_approach', $1, 'en', 'Hi', 'pending', now())`, [ids.company]));
    await denied(db.query(`insert into activities (company_id, channel, direction, summary, occurred_at) values ($1, 'email', 'outbound', 'sent it', now())`, [ids.company]));
    await denied(db.query(`insert into companies (name, industry, origin, is_client) values ('C', 'I', 'research', true)`));
    await denied(db.query(`insert into settings (key, value) values ('a', 'b')`));
    await denied(db.query(`insert into profiles (email, display_name) values ('friend@example.com', 'Friend')`));
    await denied(db.query(`insert into search_templates (code, name) values ('X1', 'X')`));
    await denied(db.query(`insert into contacts (company_id, full_name, department) values ($1, 'Direct', 'sales')`, [ids.company]));
    await denied(db.query(`insert into contacts (company_id, full_name, status) values ($1, 'No source', 'suggested')`, [ids.company]));
    await denied(db.query(`insert into contacts (company_id, full_name, status, source_id, source_quote, verified, verified_source)
      values ($1, 'Verified', 'suggested', $2, 'q', true, 'x')`, [ids.company, ids.source]));
    for (const kind of ['company', 'shepha']) await denied(db.query(`insert into exclusions (kind, name, name_key) values ($1, 'E', 'e')`, [kind]));
    await denied(db.query(`insert into exclusions (kind, value) values ('email', 'a@b.example')`));
  });
  assert.equal(await count(`exclusions where kind = 'company'`), 1);
});

test('an agent cannot pass as someone else or hide that it is an agent', async () => {
  const other = (await db.query(`select id from profiles where email = 'second@example.com'`)).rows[0].id;
  await asRequest(db, agent(owner), async () => {
    await denied(db.query(`insert into drafts (kind, company_id, language, content, created_by) values ('first_approach', $1, 'en', 'Hi', $2)`, [ids.company, other]));
    // Direct writes are gone; the gates mark what they write, whatever the payload says.
    await denied(db.query(`insert into tasks (description, assignee_id, via_agent) values ('t', $1, false)`, [owner]));
    await denied(db.query(`insert into contacts (company_id, full_name, status, source_id, source_quote, via_agent) values ($1, 'Hidden', 'suggested', $2, 'q', false)`,
      [ids.company, ids.source]));
    const { rows } = await db.query(`select via_agent from create_task('t', $1)`, [owner]);
    assert.equal(rows[0].via_agent, true);
    await assert.rejects(db.query(`select suggest_contact(jsonb_build_object('company_id', $1::bigint, 'full_name', 'Hidden', 'job_title', 'CTO',
      'source_url', 'https://example.com/h', 'quote', 'Hidden, CTO', 'via_agent', false))`, [ids.company]), /unknown field|via_agent/);
  });
});
