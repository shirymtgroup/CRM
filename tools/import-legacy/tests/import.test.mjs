// Builds a small old-format database from the old app's own schema, imports it, and checks the result in Postgres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from '../../../supabase/tests/helpers.mjs';
import { buildImport } from '../src/buildImport.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function oldDatabase(extra = '') {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'ymt-import-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec(readFileSync(path.join(root, 'server', 'src', 'schema.sql'), 'utf8'));
  old.exec(`
    insert into users (id, username, display_name, password_hash, role) values (1, 'dana', 'Dana', 'x', 'admin'), (2, 'avi', 'Avi Cohen', 'x', 'member');
    insert into settings (key, value) values ('company_name', 'YMT'), ('ai_tasks', '{}'), ('view_mode', 'focus');
    insert into workflows (id, name_he, name_en, stages) values (1, 'א', 'A', '["research","outreach","call","meeting","proposal","contract"]');
    insert into services (code, line, name_en, name_he, status, sort) values ('IL-1', 'IL', 'One', 'אחת', 'ready', 1);
    insert into companies (id, name, industry, is_client, customer_types, outreach_owner_id, employee_count, annual_revenue_usd, hq_country)
      values (7, 'O''Brien Foods', 'Food', 1, '["b2b"]', 1, 40, 2000000, 'Israel');
    insert into companies (id, name, industry, country, hq_country, employee_count, employees_min, employees_max) values (6, 'Beta', 'Tech', 'Israel', 'Germany', 5, 10, 20);
    insert into company_aliases (company_id, name, name_key, source_url) values (7, 'אובריין "פודס"', 'אובריין פודס', 'https://example.com/he');
    insert into contacts (id, company_id, full_name, department, whatsapp_consent) values (3, 7, 'Noa', 'sales', 1);
    insert into mandates (id, code, name, owner_id, status, default_workflow_id, default_deal_model) values (2, 'SH1', 'India', 1, 'active', 1, 'commission');
    insert into mandate_versions (id, mandate_id, version, target_countries, need_types, accept_rule, false_positives, proposed_service, change_note, created_by)
      values (5, 2, 1, '["India"]', '["sourcing"]', 'rule', '[]', 'svc', 'first', 1);
    update mandates set current_version_id = 5 where id = 2;
    insert into research_runs (id, mandate_id, mandate_version_id, trigger, requested_by, batch_size, status, opportunity_id) values (4, 2, 5, 'manual', 1, 5, 'done', null), (6, 2, 5, 'manual', 1, 10, 'queued', null);
    insert into sources (id, url, kind, published_on) values (9, 'https://example.com/a', 'web', '2026-11-01'), (10, 'https://example.com/b', 'web', null);
    insert into company_markets (company_id, market, status, fit, source_id, checked_at) values (7, 'india', 'exploring', 'fit', 9, '2026-11-01T00:00:00.000Z');
    insert into opportunities (id, company_id, mandate_id, mandate_version_id, run_id, owner_id, relationship_role, target_country, need_type,
      business_need, evidence_source_id, evidence_date, evidence_quote, trigger_live, status, decided_by, decided_at)
      values (11, 7, 2, 5, 4, 1, 'client', 'India', 'sourcing', 'need', 9, '2026-11-01', 'quote', 1, 'accepted', 1, '2026-11-02T10:00:00.000Z'),
             (12, 7, 2, 5, 4, 1, 'client', 'India', 'sourcing', 'other need', 10, '2026-11-01', 'quote', null, 'draft', null, null),
             (13, 6, 2, 5, 4, 1, 'client', 'India', 'sourcing', 'third', 9, '2026-11-01', 'quote', null, 'accepted', 1, '2026-11-03T10:00:00.000Z');
    update research_runs set opportunity_id = 11 where id = 6;
    insert into watch_lists (id, name) values (1, 'L');
    insert into watch_list_entries (id, list_id, name, name_key, opportunity_id) values (1, 1, 'O''Brien', 'obrien', 11);
    insert into watch_checks (entry_id, mandate_id, last_checked_at, last_run_id) values (1, 2, '2026-11-01T00:00:00.000Z', 4);
    insert into contact_proposals (id, opportunity_id, company_id, full_name, name_key, job_title, source_id, quote, status, contact_id, decided_by, decided_at)
      values (1, 11, 7, 'Noa', 'noa', 'CEO', 9, 'Noa, CEO', 'confirmed', 3, 1, '2026-11-04T00:00:00.000Z'),
             (2, 11, 7, 'Ruth', 'ruth', 'VP', 9, 'Ruth, VP', 'proposed', null, null, null);
    insert into run_drops (run_id, company_name, reason) values (4, 'Gone', 'ymt_blocked');
    insert into blocked_companies (name, name_key, blocked_by, company_id) values ('Bad', 'bad', 1, null), ('Beta', 'beta', 1, 6), ('Beta 2', 'beta', 1, 6);
    insert into shepha_exclusions (name, name_key, registry_number, note) values ('Client', 'client', '51-1', 'xls');
    insert into suppressions (kind, value, contact_id) values ('email', 'noa@obrien.example', 3);
    insert into deals (id, company_id, workflow_id, title, stage, owner_id, deal_model, opportunity_id, expected_value_usd) values (8, 7, 1, 'Deal', 'call', 2, 'retainer', 11, 500),
      (9, 6, 1, 'By hand', 'contract', 1, 'retainer', null, 0);
    insert into approvals (id, kind, opportunity_id, deal_id, company_id, contact_id, language, content, status, created_by, sent_by, sent_at)
      values (2, 'first_approach', 11, null, 7, 3, 'en', 'Hello', 'sent', 1, 1, '2026-11-03T09:00:00.000Z'),
             (3, 'company_brief', null, null, 7, null, 'en', 'Brief', 'pending', 1, null, null),
             (4, 'approach_followup', null, 9, 6, null, 'en', 'Again', 'pending', 1, null, null);
    insert into interactions (company_id, deal_id, channel, direction, summary, occurred_at, user_id) values (7, 8, 'note', 'internal', 'note', '2026-11-03T09:00:00.000Z', 1);
    insert into meetings (id, company_id, deal_id, title, scheduled_at, status) values (1, 6, 9, 'Demo', '2026-11-05T09:00:00.000Z', 'done');
    insert into tasks (company_id, description, assignee, due_date, done) values (7, 'Call', 'Dana', '2026-12-20', 1), (7, 'Send', ' avi cohen ', null, 0);
    insert into templates (kind, name, language, subject, body) values ('followup_email', 'Follow-up', 'en', 'Re', 'Body'), ('quote', 'Quote', 'en', null, 'Q');
    insert into audit_log (user_id, action, entity, entity_id) values (1, 'auth.login', 'users', 1), (1, 'opportunity.accept', 'opportunities', 11);
    insert into ai_usage (task, provider, model, input_tokens, output_tokens, cache_read_tokens, web_searches, cost_usd) values ('judge', 'p', 'm', 1, 1, 0, 0, 0.1);
    ${extra}
  `);
  old.close();
  return file;
}

const emails = { dana: 'Dana@Example.com', avi: 'avi@example.com' };

test('the old data arrives in the new shape with real types, and nothing is lost silently', async () => {
  const result = buildImport(oldDatabase(), { emails });
  const db = await createDatabase();
  await db.exec(result.sql);
  const all = async (sql) => (await db.query(sql)).rows;
  const one = async (sql) => (await all(sql))[0];

  const dana = (await one(`select id, email from profiles where email = 'dana@example.com'`)).id;
  const avi = (await one(`select id from profiles where email = 'avi@example.com'`)).id;

  const company = await one(`select name, is_client, customer_types, outreach_owner_id, other_names, name_keys, markets, employees_min, employees_max,
    revenue_usd_min, revenue_usd_max, country, notes from companies where id = 7`);
  // The outreach owner is the owner of the company's current accepted lead (R-BOARD-11), not the one in the old file.
  assert.deepEqual(company, {
    name: "O'Brien Foods", is_client: true, customer_types: ['b2b'], outreach_owner_id: avi, other_names: ['אובריין "פודס"'],
    name_keys: ["o brien foods", 'אובריין פודס'],
    markets: { india: { status: 'exploring', fit: 'fit', note: null, source_url: 'https://example.com/a', checked_at: '2026-11-01T00:00:00.000Z' } },
    employees_min: 40, employees_max: 40, revenue_usd_min: 2000000, revenue_usd_max: 2000000, country: 'Israel', notes: null,
  });
  const beta = await one(`select employees_min, employees_max, country, notes from companies where id = 6`);
  assert.deepEqual(beta, { employees_min: 10, employees_max: 20, country: 'Germany',
    notes: 'Employees (single figure before 2026-12-10): 5\nCountry before 2026-12-10 (the HQ country "Germany" is kept): Israel' });

  // A card and its deal are one lead, under the card's id; the deal's stage folds into three.
  const lead = await one(`select status, stage, owner_id, deal_model, expected_value_usd, trigger_live, decided_by, evidence_date::text as evidence_date,
    search_session_id, evidence_check, origin from leads where id = 11`);
  assert.deepEqual(lead, { status: 'open', stage: 'meeting', owner_id: avi, deal_model: 'retainer', expected_value_usd: 500, trigger_live: true,
    decided_by: dana, evidence_date: '2026-11-01', search_session_id: 4, evidence_check: 'unchecked', origin: 'research' });
  assert.deepEqual(await one(`select status, stage, deal_model from leads where id = 12`), { status: 'needs_review', stage: null, deal_model: null });
  // Accepted without a deal: open at the first stage, the template's model.
  assert.deepEqual(await one(`select status, stage, deal_model from leads where id = 13`), { status: 'open', stage: 'approach', deal_model: 'commission' });
  // A deal without a card becomes a lead made by hand.
  assert.deepEqual(await one(`select id, origin, status, stage, business_need, company_id from leads where id = 14`),
    { id: 14, origin: 'manual', status: 'open', stage: 'quote', business_need: 'By hand', company_id: 6 });

  assert.equal((await one(`select current_version_id from search_templates where id = 2`)).current_version_id, 5);
  assert.deepEqual((await all(`select id, status, lead_id from search_sessions order by id`)), [{ id: 4, status: 'finished', lead_id: null }, { id: 6, status: 'failed', lead_id: 11 }]);
  const skipped = (await one(`select skipped from search_sessions where id = 4`)).skipped;
  assert.equal(skipped.length, 1);
  assert.deepEqual([skipped[0].company_name, skipped[0].reason], ['Gone', 'excluded']);
  assert.deepEqual(await one(`select lead_id, checks from watch_list_entries where id = 1`),
    { lead_id: 11, checks: { 2: { at: '2026-11-01T00:00:00.000Z', session_id: 4 } } });

  // Suggested people: the confirmed one is the existing contact (with its source); the proposed one is a new suggested contact.
  const contacts = await all(`select id, full_name, status, lead_id, source_id, source_quote, department from contacts order by id`);
  assert.deepEqual(contacts, [
    { id: 3, full_name: 'Noa', status: 'confirmed', lead_id: 11, source_id: 9, source_quote: 'Noa, CEO', department: 'sales' },
    { id: 4, full_name: 'Ruth', status: 'suggested', lead_id: 11, source_id: 9, source_quote: 'Ruth, VP', department: null },
  ]);

  const exclusions = await all(`select kind, name, value, company_id, contact_id, registry_number, reason from exclusions order by id`);
  assert.deepEqual(exclusions, [
    { kind: 'company', name: 'Bad', value: null, company_id: null, contact_id: null, registry_number: null, reason: null },
    { kind: 'company', name: 'Beta', value: null, company_id: 6, contact_id: null, registry_number: null, reason: null },
    { kind: 'company', name: 'Beta 2', value: null, company_id: null, contact_id: null, registry_number: null, reason: null },
    { kind: 'shepha', name: 'Client', value: null, company_id: null, contact_id: null, registry_number: '51-1', reason: 'xls' },
    { kind: 'email', name: null, value: 'noa@obrien.example', company_id: null, contact_id: 3, registry_number: null, reason: null },
  ]);

  assert.equal((await one(`select kind from message_templates`)).kind, 'approach_followup');
  assert.deepEqual((await all(`select id, status, sent_by, lead_id from drafts order by id`)),
    [{ id: 2, status: 'sent', sent_by: dana, lead_id: 11 }, { id: 4, status: 'pending', sent_by: null, lead_id: 14 }]);
  assert.equal((await one(`select lead_id from activities`)).lead_id, 11);
  assert.deepEqual(await one(`select lead_id, status from meetings`), { lead_id: 14, status: 'done' });
  assert.deepEqual(await all(`select description, assignee_id from tasks order by id`), [{ description: 'Call', assignee_id: dana }, { description: 'Send', assignee_id: avi }]);

  // The copy itself is not recorded as changes; only the carried-over history and the suggestion decision are there.
  assert.deepEqual((await all(`select action, entity, entity_id, actor_id from audit_log order by id`)), [
    { action: 'opportunity.accept', entity: 'opportunities', entity_id: '11', actor_id: dana },
    { action: 'update', entity: 'contacts', entity_id: '3', actor_id: dana },
  ]);
  // ...and auditing is back on afterwards, with new ids continuing after the old ones.
  const added = await one(`insert into companies (name, industry) values ('Next', 'Tech') returning id`);
  assert.equal(added.id, 8);
  assert.equal(Number((await one(`select count(*) as n from audit_log where entity = 'companies'`)).n), 1);
  assert.equal((await one(`insert into leads (company_id, origin, target_country, need_type, business_need, status) values (7, 'manual', 'India', 'other', 'n', 'needs_review') returning id`)).id, 15);
  assert.equal((await one(`insert into contacts (company_id, full_name, department) values (7, 'New', 'sales') returning id`)).id, 5);

  assert.equal(result.counts.settings, 1);
  assert.equal(result.counts.leads, 4);
  assert.equal(result.counts.exclusions, 5);
  assert.equal(result.leftOut.ai_usage, 1);
  assert.equal(result.leftOut.workflows, 1);
  assert.equal(result.leftOut.watch_checks, undefined);
  assert.equal(result.leftOut['approvals (other kinds)'], 1);
  assert.equal(result.leftOut['templates (other kinds)'], 1);
  assert.equal(result.leftOut['audit_log (sign-ins)'], 1);

  // First sign-in with that e-mail takes over the profile and everything that points at it.
  const user = await one(`insert into auth.users (email) values ('dana@example.com') returning id`);
  assert.equal((await one(`select decided_by from leads where id = 11`)).decided_by, user.id);
  assert.equal((await one(`select assignee_id from tasks where description = 'Call'`)).assignee_id, user.id);
});

test('an old user without an e-mail stops the import with a clear message', () => {
  assert.throws(() => buildImport(oldDatabase(), { emails: { dana: 'd@example.com' } }), /No e-mail given for the old user "avi"/);
});

test('a task whose assignee is not exactly one old user stops the import with a clear message', () => {
  const file = oldDatabase(`insert into tasks (description, assignee) values ('Ghost', 'Nobody Here');`);
  assert.throws(() => buildImport(file, { emails }), /not exactly one old user's display name: Nobody Here/);
});
