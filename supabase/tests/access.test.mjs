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
  const workflow = await one(`insert into workflows (name_he, name_en, stages) values ('א', 'A', '["research"]') returning id`);
  const company = await one(`insert into companies (name, industry) values ('Acme', 'Food') returning id`);
  const template = await one(`insert into search_templates (code, name) values ('SH1', 'India') returning id`);
  const version = await one(
    `insert into search_template_versions (search_template_id, version, target_countries, need_types, accept_rule,
       false_positives, proposed_service, change_note) values ($1, 1, '["India"]', '[]', 'rule', '[]', 'svc', 'first') returning id`, [template]);
  const source = await one(`insert into evidence_sources (url, kind) values ('https://example.com/a', 'web') returning id`);
  const card = await one(
    `insert into lead_cards (company_id, relationship_role, target_country, need_type, business_need, evidence_source_id,
       evidence_date, evidence_quote, status) values ($1, 'client', 'India', 'sourcing', 'need', $2, '2026-12-01', 'quote', 'needs_review') returning id`,
    [company, source]);
  const deal = await one(
    `insert into deals (company_id, workflow_id, title, stage, deal_model) values ($1, $2, 'Deal', 'research', 'retainer') returning id`, [company, workflow]);
  const draft = await one(
    `insert into drafts (kind, company_id, language, content, created_by) values ('first_approach', $1, 'en', 'Hello', $2) returning id`, [company, owner]);
  await db.query(`insert into settings (key, value) values ('k', 'v')`);
  await db.query(`insert into excluded_companies (name, name_key) values ('Bad', 'bad')`);
  ids = { workflow, company, template, version, source, card, deal, draft };
});

const count = async (table) => Number((await db.query(`select count(*) as n from ${table}`)).rows[0].n);
const denied = (promise) => assert.rejects(promise, /row-level security|permission denied/);

test('every public table has row level security and at least one policy', async () => {
  const { rows } = await db.query(`
    select c.relname, c.relrowsecurity, (select count(*) from pg_policy p where p.polrelid = c.oid) as policies
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'`);
  assert.ok(rows.length >= 29);
  for (const row of rows) {
    assert.equal(row.relrowsecurity, true, `${row.relname} has no row level security`);
    assert.ok(Number(row.policies) > 0, `${row.relname} has no policies`);
  }
});

test('a signed-out request reads nothing', async () => {
  await asRequest(db, null, async () => {
    for (const table of ['companies', 'contacts', 'lead_cards', 'profiles', 'settings']) {
      await denied(db.query(`select * from ${table}`));
    }
  });
});

test('a signed-in account that is not a member reads nothing and writes nothing', async () => {
  const stranger = person('00000000-0000-0000-0000-00000000dead');
  await asRequest(db, stranger, async () => {
    assert.equal(await count('companies'), 0);
    assert.equal(await count('profiles'), 0);
    await denied(db.query(`insert into companies (name, industry) values ('X', 'Y')`));
  });
});

test('sign-in is refused for an e-mail that is not on the allow-list', async () => {
  await assert.rejects(db.query(`insert into auth.users (email) values ('intruder@example.com')`), /allow-list/);
});

test('first sign-in gives the profile the account id, and references follow', async () => {
  await db.query(`insert into profiles (email, display_name) values ('second@example.com', 'Second')`);
  const before = (await db.query(`select id from profiles where email = 'second@example.com'`)).rows[0].id;
  await db.query(`update companies set outreach_owner_id = $1 where id = $2`, [before, ids.company]);
  const { rows } = await db.query(`insert into auth.users (email) values ('Second@Example.com') returning id`);
  const company = (await db.query(`select outreach_owner_id from companies where id = $1`, [ids.company])).rows[0];
  assert.equal(company.outreach_owner_id, rows[0].id);
  assert.notEqual(before, rows[0].id);
});

test('a person reads and changes the CRM', async () => {
  await asRequest(db, person(owner), async () => {
    assert.equal(await count('companies'), 1);
    await db.query(`update lead_cards set status = 'accepted', decided_by = $1, decided_at = now() where id = $2`, [owner, ids.card]);
    await db.query(`update drafts set status = 'approved' where id = $1`, [ids.draft]);
    await db.query(`update settings set value = 'w' where key = 'k'`);
  });
  await db.query(`update lead_cards set status = 'needs_review', decided_by = null, decided_at = null where id = $1`, [ids.card]);
  await db.query(`update drafts set status = 'pending' where id = $1`, [ids.draft]);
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
    assert.equal(await count('deals'), 1);
  });
});

test('an agent adds and proposes, and its rows are marked', async () => {
  await asRequest(db, agent(owner), async () => {
    const session = (await db.query(
      `insert into search_sessions (search_template_id, search_template_version_id, batch_size) values ($1, $2, 10) returning id, via_agent`,
      [ids.template, ids.version])).rows[0];
    assert.equal(session.via_agent, true);
    const company = (await db.query(`insert into companies (name, industry, origin) values ('NewCo', 'Tech', 'research') returning id`)).rows[0].id;
    const source = (await db.query(`insert into evidence_sources (url, kind) values ('https://example.com/b', 'web') returning id`)).rows[0].id;
    const card = (await db.query(
      `insert into lead_cards (company_id, search_session_id, relationship_role, target_country, need_type, business_need,
         evidence_source_id, evidence_date, evidence_quote, status)
       values ($1, $2, 'client', 'India', 'sourcing', 'need', $3, '2026-12-02', 'quote', 'needs_review') returning id, via_agent`,
      [company, session.id, source])).rows[0];
    assert.equal(card.via_agent, true);
    await db.query(`insert into skipped_companies (search_session_id, company_name, reason) values ($1, 'Old', 'stale')`, [session.id]);
    await db.query(
      `insert into suggested_contacts (lead_card_id, company_id, full_name, name_key, job_title, source_id, quote)
       values ($1, $2, 'Noa', 'noa', 'CEO', $3, 'Noa, CEO')`, [card.id, company, source]);
    await db.query(`insert into drafts (kind, company_id, lead_card_id, language, content) values ('first_approach', $1, $2, 'en', 'Hi')`, [company, card.id]);
    await db.query(`insert into activities (company_id, channel, direction, summary, occurred_at) values ($1, 'note', 'internal', 'note', now())`, [company]);
    await db.query(`insert into tasks (company_id, description, assignee) values ($1, 'Propose: move to meeting stage', 'Owner')`, [company]);
    await db.query(`update search_sessions set status = 'finished', finished_at = now(), cards_created = 1 where id = $1`, [session.id]);
    // A finished session is closed to the agent as well.
    assert.equal((await db.query(`update search_sessions set summary = 'again' where id = $1`, [session.id])).affectedRows, 0);
  });
  const logged = (await db.query(`select via_agent, actor_id from audit_log where entity = 'lead_cards' and action = 'insert' order by id desc limit 1`)).rows[0];
  assert.equal(logged.via_agent, true);
  assert.equal(logged.actor_id, owner);
});

test('an agent cannot decide, approve, send, move, delete or change settings', async () => {
  await asRequest(db, agent(owner), async () => {
    const none = async (sql, params) => assert.equal((await db.query(sql, params)).affectedRows, 0, sql);
    await none(`update lead_cards set status = 'accepted' where id = $1`, [ids.card]);
    await none(`update lead_cards set status = 'rejected' where id = $1`, [ids.card]);
    await none(`update drafts set status = 'approved' where id = $1`, [ids.draft]);
    await none(`update drafts set status = 'sent', sent_at = now() where id = $1`, [ids.draft]);
    await none(`update drafts set content = 'changed' where id = $1`, [ids.draft]);
    await none(`update deals set stage = 'contract', status = 'won' where id = $1`, [ids.deal]);
    await none(`update companies set is_client = true where id = $1`, [ids.company]);
    await none(`update settings set value = 'x' where key = 'k'`);
    await none(`update search_templates set status = 'active' where id = $1`, [ids.template]);
    await none(`update contacts set email = 'x@x.example'`);
    await none(`update profiles set display_name = 'x'`);
    for (const table of ['companies', 'contacts', 'lead_cards', 'drafts', 'deals', 'excluded_companies', 'do_not_contact_entries', 'tasks', 'search_templates', 'profiles']) {
      await none(`delete from ${table}`);
    }
    await denied(db.query(`insert into lead_cards (company_id, relationship_role, target_country, need_type, business_need, evidence_source_id, evidence_date, evidence_quote, status)
      values ($1, 'client', 'Japan', 'sourcing', 'need', $2, '2026-12-01', 'q', 'accepted')`, [ids.company, ids.source]));
    await denied(db.query(`insert into drafts (kind, company_id, language, content, status) values ('first_approach', $1, 'en', 'Hi', 'approved')`, [ids.company]));
    await denied(db.query(`insert into drafts (kind, company_id, language, content, status, sent_at) values ('first_approach', $1, 'en', 'Hi', 'pending', now())`, [ids.company]));
    await denied(db.query(`insert into activities (company_id, channel, direction, summary, occurred_at) values ($1, 'email', 'outbound', 'sent it', now())`, [ids.company]));
    await denied(db.query(`insert into companies (name, industry, origin, is_client) values ('C', 'I', 'research', true)`));
    await denied(db.query(`insert into settings (key, value) values ('a', 'b')`));
    await denied(db.query(`insert into profiles (email, display_name) values ('friend@example.com', 'Friend')`));
    await denied(db.query(`insert into search_templates (code, name) values ('X1', 'X')`));
    await denied(db.query(`insert into contacts (company_id, full_name, department) values ($1, 'Direct', 'sales')`, [ids.company]));
    await denied(db.query(`insert into do_not_contact_entries (kind, value) values ('email', 'a@b.example')`));
    await denied(db.query(`insert into excluded_companies (name, name_key) values ('E', 'e')`));
    await denied(db.query(`insert into deals (company_id, workflow_id, title, stage, deal_model) values ($1, $2, 'D', 'research', 'retainer')`, [ids.company, ids.workflow]));
  });
  assert.equal(await count('excluded_companies'), 1);
});

test('an agent cannot pass as someone else or hide that it is an agent', async () => {
  const other = (await db.query(`select id from profiles where email = 'second@example.com'`)).rows[0].id;
  await asRequest(db, agent(owner), async () => {
    await denied(db.query(`insert into drafts (kind, company_id, language, content, created_by) values ('first_approach', $1, 'en', 'Hi', $2)`, [ids.company, other]));
    const { rows } = await db.query(`insert into tasks (description, assignee, via_agent) values ('t', 'Owner', false) returning via_agent`);
    assert.equal(rows[0].via_agent, true);
  });
});
