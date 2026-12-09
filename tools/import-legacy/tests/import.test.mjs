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

function oldDatabase() {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'ymt-import-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec(readFileSync(path.join(root, 'server', 'src', 'schema.sql'), 'utf8'));
  old.exec(`
    insert into users (id, username, display_name, password_hash, role) values (1, 'dana', 'Dana', 'x', 'admin');
    insert into settings (key, value) values ('company_name', 'YMT'), ('ai_tasks', '{}'), ('view_mode', 'focus');
    insert into workflows (id, name_he, name_en, stages) values (1, 'א', 'A', '["research","meeting"]');
    insert into services (code, line, name_en, name_he, status, sort) values ('IL-1', 'IL', 'One', 'אחת', 'ready', 1);
    insert into companies (id, name, industry, is_client, customer_types, outreach_owner_id) values (7, 'O''Brien Foods', 'Food', 1, '["b2b"]', 1);
    insert into contacts (id, company_id, full_name, department, whatsapp_consent) values (3, 7, 'Noa', 'sales', 1);
    insert into mandates (id, code, name, owner_id, status) values (2, 'SH1', 'India', 1, 'active');
    insert into mandate_versions (id, mandate_id, version, target_countries, need_types, accept_rule, false_positives, proposed_service, change_note, created_by)
      values (5, 2, 1, '["India"]', '["sourcing"]', 'rule', '[]', 'svc', 'first', 1);
    update mandates set current_version_id = 5 where id = 2;
    insert into research_runs (id, mandate_id, mandate_version_id, trigger, requested_by, batch_size, status) values (4, 2, 5, 'manual', 1, 5, 'done'), (6, 2, 5, 'manual', 1, 10, 'queued');
    insert into sources (id, url, kind, published_on) values (9, 'https://example.com/a', 'web', '2026-11-01');
    insert into opportunities (id, company_id, mandate_id, mandate_version_id, run_id, owner_id, relationship_role, target_country, need_type,
      business_need, evidence_source_id, evidence_date, evidence_quote, trigger_live, status, decided_by, decided_at)
      values (11, 7, 2, 5, 4, 1, 'client', 'India', 'sourcing', 'need', 9, '2026-11-01', 'quote', 1, 'accepted', 1, '2026-11-02T10:00:00.000Z');
    insert into run_drops (run_id, company_name, reason) values (4, 'Gone', 'ymt_blocked');
    insert into blocked_companies (name, name_key, blocked_by) values ('Bad', 'bad', 1);
    insert into deals (id, company_id, workflow_id, title, stage, owner_id, deal_model, opportunity_id) values (8, 7, 1, 'Deal', 'research', 1, 'retainer', 11);
    insert into approvals (id, kind, opportunity_id, company_id, contact_id, language, content, status, created_by, sent_by, sent_at)
      values (2, 'first_approach', 11, 7, 3, 'en', 'Hello', 'sent', 1, 1, '2026-11-03T09:00:00.000Z'),
             (3, 'company_brief', null, 7, null, 'en', 'Brief', 'pending', 1, null, null);
    insert into interactions (company_id, deal_id, channel, direction, summary, occurred_at, user_id) values (7, 8, 'note', 'internal', 'note', '2026-11-03T09:00:00.000Z', 1);
    insert into tasks (company_id, description, assignee, due_date, done) values (7, 'Call', 'Dana', '2026-12-20', 1);
    insert into templates (kind, name, language, subject, body) values ('followup_email', 'Follow-up', 'en', 'Re', 'Body'), ('quote', 'Quote', 'en', null, 'Q');
    insert into audit_log (user_id, action, entity, entity_id) values (1, 'auth.login', 'users', 1), (1, 'opportunity.accept', 'opportunities', 11);
    insert into ai_usage (task, provider, model, input_tokens, output_tokens, cache_read_tokens, web_searches, cost_usd) values ('judge', 'p', 'm', 1, 1, 0, 0, 0.1);
  `);
  old.close();
  return file;
}

test('the old data arrives under the new names with real types, and nothing is lost silently', async () => {
  const result = buildImport(oldDatabase(), { emails: { dana: 'Dana@Example.com' } });
  const db = await createDatabase();
  await db.exec(result.sql);
  const one = async (sql) => (await db.query(sql)).rows[0];

  const profile = await one(`select id, email from profiles`);
  assert.equal(profile.email, 'dana@example.com');

  const company = await one(`select name, is_client, customer_types, outreach_owner_id from companies where id = 7`);
  assert.deepEqual(company, { name: "O'Brien Foods", is_client: true, customer_types: ['b2b'], outreach_owner_id: profile.id });

  const card = await one(`select status, trigger_live, decided_by, evidence_date::text as evidence_date, search_session_id, evidence_check from lead_cards where id = 11`);
  assert.deepEqual(card, { status: 'accepted', trigger_live: true, decided_by: profile.id, evidence_date: '2026-11-01', search_session_id: 4, evidence_check: 'unchecked' });

  assert.equal((await one(`select current_version_id from search_templates where id = 2`)).current_version_id, 5);
  assert.deepEqual((await db.query(`select id, status from search_sessions order by id`)).rows, [{ id: 4, status: 'finished' }, { id: 6, status: 'failed' }]);
  assert.equal((await one(`select reason from skipped_companies`)).reason, 'excluded');
  assert.equal((await one(`select lead_card_id from deals where id = 8`)).lead_card_id, 11);
  assert.equal((await one(`select kind from message_templates`)).kind, 'approach_followup');
  assert.deepEqual((await db.query(`select id, status, sent_by from drafts`)).rows, [{ id: 2, status: 'sent', sent_by: profile.id }]);

  // The copy itself is not recorded as changes; only the carried-over history is there.
  assert.deepEqual((await db.query(`select action, actor_id from audit_log`)).rows, [{ action: 'opportunity.accept', actor_id: profile.id }]);
  // ...and auditing is back on afterwards, with new ids continuing after the old ones.
  const added = await one(`insert into companies (name, industry) values ('Next', 'Tech') returning id`);
  assert.equal(added.id, 8);
  assert.equal(Number((await one(`select count(*) as n from audit_log where entity = 'companies'`)).n), 1);

  assert.equal(result.counts.settings, 1);
  assert.equal(result.leftOut.ai_usage, 1);
  assert.equal(result.leftOut['approvals (other kinds)'], 1);
  assert.equal(result.leftOut['templates (other kinds)'], 1);
  assert.equal(result.leftOut['audit_log (sign-ins)'], 1);

  // First sign-in with that e-mail takes over the profile and everything that points at it.
  const user = await one(`insert into auth.users (email) values ('dana@example.com') returning id`);
  assert.equal((await one(`select decided_by from lead_cards where id = 11`)).decided_by, user.id);
});

test('an old user without an e-mail stops the import with a clear message', () => {
  assert.throws(() => buildImport(oldDatabase(), { emails: {} }), /No e-mail given for the old user "dana"/);
});
