// Migration 14: the gates that became SECURITY DEFINER still check their caller and still record the real person, and
// the rules of docs/rule-inventory.md that were added there. The access matrix itself is policies.test.mjs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';

let db;
let owner;
let company;

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const asOwner = (work) => asRequest(db, person(owner), work);
const refused = (promise, code, message) => assert.rejects(promise, (error) => {
  assert.equal(error.code, code, error.message);
  if (message) assert.match(error.message, message);
  return true;
});

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  company = (await one(`insert into companies (name, industry, country) values ('Acme', 'Food', 'Israel') returning id`)).id;
});

test('the gates that write without a policy still refuse agents and signed-out callers, and audit the person', async () => {
  const calls = [
    `select schedule_meeting('M', now(), null, ${company})`,
    `select cancel_meeting(1)`, `select change_meeting(1, 'x')`, `select complete_meeting(1, 's')`,
    `select save_search_template(null, '{}', '{}', 'n')`, `select set_search_template_status(1, 'paused')`,
    `select import_watch_list('L', null, null, '[]')`, `select add_watch_list_rows(1, '[]')`,
    `select send_watch_list_entries_to_review(1, '{1}')`, `select exclude_company('X')`, `select remove_exclusion(1)`,
    `select replace_shepha_list('[]')`, `select set_trigger_live(1, true)`, `select complete_tasks('{1}')`,
  ];
  await asRequest(db, agent(owner), async () => {
    for (const sql of calls) await refused(db.query(sql), '42501');
  });
  await asRequest(db, null, async () => {
    for (const sql of calls) await assert.rejects(db.query(sql), /permission denied/, sql);
  });
  const stranger = person('00000000-0000-0000-0000-00000000dead');
  await asRequest(db, stranger, async () => {
    for (const sql of calls) await refused(db.query(sql), '42501');
  });
  const meeting = await asOwner(() => one(`select id from schedule_meeting('Intro', now(), null, $1)`, [company]));
  const logged = await one(`select actor_id, via_agent from audit_log where entity = 'meetings' and entity_id = $1::text and action = 'insert'`, [meeting.id]);
  assert.deepEqual(logged, { actor_id: owner, via_agent: false });
});

test('R-TPL-10: an active template has an owner, and its owner cannot be removed from the allow-list', async () => {
  const other = await addMember(db, 'second@example.com', 'Second');
  await assert.rejects(db.query(`insert into search_templates (code, name, status) values ('NO1', 'No owner', 'active')`), /search_templates_active_owner/);
  const template = (await one(`insert into search_templates (code, name, status, owner_id) values ('OW1', 'Owned', 'active', $1) returning id`, [other])).id;
  await assert.rejects(db.query(`delete from profiles where id = $1`, [other]), /search_templates_active_owner/);
  await db.query(`update search_templates set status = 'paused' where id = $1`, [template]);
  await db.query(`delete from profiles where id = $1`, [other]);
  assert.equal((await one(`select owner_id from search_templates where id = $1`, [template])).owner_id, null);
});

test('R-TPL-08: every version has a change note of 1 to 3,000 characters', async () => {
  const template = (await one(`insert into search_templates (code, name) values ('CN1', 'Notes') returning id`)).id;
  const version = (note) => db.query(`insert into search_template_versions (search_template_id, version, target_countries, need_types,
    accept_rule, false_positives, proposed_service, change_note) values ($1, 1, '["India"]', '[]', 'r', '[]', 's', $2)`, [template, note]);
  await assert.rejects(version(''), /search_template_versions_change_note/);
  await assert.rejects(version('x'.repeat(3001)), /search_template_versions_change_note/);
  await version('Initial version');
});

test('R-SET-04: an offering keeps its code and line; its names are 1 to 200 characters', async () => {
  await db.query(`insert into offerings (code, line, name_en, name_he, status, sort) values ('IL-90', 'IL', 'Old', 'ישן', 'ready', 90)`);
  await asOwner(async () => {
    await db.query(`update offerings set name_en = 'New', status = 'in_build' where code = 'IL-90'`);
    await refused(db.query(`update offerings set code = 'IL-91' where code = 'IL-90'`), '23514', /code and line/);
    await refused(db.query(`update offerings set line = 'GL' where code = 'IL-90'`), '23514', /code and line/);
    await assert.rejects(db.query(`update offerings set name_he = '' where code = 'IL-90'`), /offerings_names/);
    await assert.rejects(db.query(`update offerings set name_en = $1 where code = 'IL-90'`, ['x'.repeat(201)]), /offerings_names/);
  });
});

test('R-CO-02: a contact e-mail looks like an address', async () => {
  await asOwner(async () => {
    await assert.rejects(db.query(`insert into contacts (company_id, full_name, department, email) values ($1, 'Bad Mail', 'sales', 'not-an-address')`, [company]),
      /contacts_email_format/);
    await db.query(`insert into contacts (company_id, full_name, department, email) values ($1, 'Good Mail', 'sales', 'good@acme.example')`, [company]);
  });
});

test('R-SUG-05..07: a suggestion is confirmed or dismissed once; confirming verifies it from its source and refuses a twin', async () => {
  const source = (await one(`insert into evidence_sources (url, kind) values ('https://acme.example/team', 'web') returning id`)).id;
  const suggest = async (name, email = null) => (await one(
    `insert into contacts (company_id, full_name, job_title, status, source_id, source_quote, email)
     values ($1, $2, 'CEO', 'suggested', $3, 'q', $4) returning id`, [company, name, source, email])).id;
  const first = await suggest('Rina Cohen', 'rina@acme.example');
  const second = await suggest('Avi Levi');
  const twin = await suggest('Rina  Cohen');
  await asOwner(async () => {
    const confirmed = await one(`update contacts set status = 'confirmed', department = 'management' where id = $1
      returning verified, verified_source, verified_by, verified_at is not null as dated, preferred_channel`, [first]);
    assert.deepEqual(confirmed, { verified: true, verified_source: 'https://acme.example/team', verified_by: owner, dated: true, preferred_channel: 'email' });
    // No e-mail or LinkedIn: the switchboard.
    assert.equal((await one(`update contacts set status = 'confirmed', department = 'sales' where id = $1 returning preferred_channel`, [second])).preferred_channel, 'switchboard');
    // A suggestion of the same person as a confirmed contact is not confirmed again (dismiss it instead).
    await refused(db.query(`update contacts set status = 'confirmed', department = 'sales' where id = $1`, [twin]), '23505', /already a confirmed contact/);
    await db.query(`update contacts set status = 'dismissed', dismiss_reason = 'not_relevant' where id = $1`, [twin]);
    // Once decided, the status stays.
    for (const [id, status] of [[twin, 'confirmed'], [twin, 'suggested'], [first, 'dismissed'], [first, 'suggested']]) {
      await refused(db.query(`update contacts set status = $2, department = 'sales', dismiss_reason = null where id = $1`, [id, status]), '23514', /Only a suggested contact/);
    }
  });
});

test('R-EVI-09: a person marks a job posting or distributor page live or gone; other triggers cannot be checked', async () => {
  const source = (await one(`insert into evidence_sources (url, kind) values ('https://acme.example/jobs', 'job') returning id`)).id;
  const lead = async (kind, url) => (await one(`insert into leads (company_id, origin, relationship_role, target_country, need_type, business_need,
      evidence_source_id, evidence_date, evidence_quote, status, trigger_kind)
    values ($1, 'research', 'client', 'India', 'other', 'need', $2, current_date, 'q', 'needs_review', $3) returning id`,
    [company, url ?? source, kind])).id;
  const posting = await lead('job_posting');
  const other = (await one(`insert into evidence_sources (url, kind) values ('https://acme.example/mou', 'web') returning id`)).id;
  const mou = await lead('mou', other);
  await asOwner(async () => {
    const gone = await one(`select trigger_live, trigger_checked_at is not null as checked from set_trigger_live($1, false)`, [posting]);
    assert.deepEqual(gone, { trigger_live: false, checked: true });
    assert.equal((await one(`select trigger_live from set_trigger_live($1, true)`, [posting])).trigger_live, true);
    await refused(db.query(`select set_trigger_live($1, true)`, [mou]), '23514', /job posting or a distributor search/);
    await refused(db.query(`select set_trigger_live(999999, true)`), 'P0002');
    await refused(db.query(`select set_trigger_live($1, null)`, [posting]), '22023');
  });
  assert.equal((await one(`select actor_id from audit_log where entity = 'leads' and entity_id = $1::text and detail like '%trigger_live%' order by id desc limit 1`, [posting])).actor_id, owner);
});

test('R-TASK-04: 1 to 500 tasks are marked done at once, or none', async () => {
  const task = async () => (await one(`insert into tasks (description, assignee_id) values ('T', $1) returning id`, [owner])).id;
  const a = await task();
  const b = await task();
  await asOwner(async () => {
    await refused(db.query(`select complete_tasks('{}')`), '22023');
    await refused(db.query(`select complete_tasks($1)`, [Array.from({ length: 501 }, (_, i) => i + 1)]), '22023');
    await refused(db.query(`select complete_tasks(array[$1::bigint, null])`, [a]), '22023');
    await refused(db.query(`select complete_tasks(array[$1::bigint, 999999])`, [a]), 'P0002');
    assert.equal((await one(`select done from tasks where id = $1`, [a])).done, false);
    assert.equal((await one(`select complete_tasks(array[$1::bigint, $2, $1]) as n`, [a, b])).n, 2);
  });
  assert.equal(Number((await one(`select count(*) as n from tasks where id in ($1, $2) and done`, [a, b])).n), 2);
});
