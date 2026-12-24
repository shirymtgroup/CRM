// The call tool and the preparations made in it (migration 20261224000006; docs/rule-inventory.md R-CALL-01 to R-CALL-08).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person } from './helpers.mjs';

let db;
let shir;
let omer;
let acme;
let lead;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const as = (who, sql, params = []) => asRequest(db, person(who), async () => (await db.query(sql, params)).rows[0]);

before(async () => {
  db = await createDatabase();
  shir = await addMember(db, 'shir@example.com', 'Shir');
  omer = await addMember(db, 'omer@example.com', 'Omer');
  acme = (await one(`insert into companies (name, industry) values ('Acme', 'Water') returning id`)).id;
  lead = (await one(`insert into leads (company_id, origin, target_country, need_type, business_need, status)
    values ($1, 'manual', 'India', 'other', 'A distributor', 'open') returning id`, [acme])).id;
});

test('R-CALL-01: an uploaded tool names who uploaded it, and only a file of a sensible size is taken', async () => {
  const saved = await as(shir, `insert into call_tools (file_name, html) values ('tool.html', '<!doctype html>') returning uploaded_by`);
  assert.equal(saved.uploaded_by, shir);
  for (const html of ['', 'x'.repeat(3_000_001)]) {
    await assert.rejects(as(shir, `insert into call_tools (file_name, html) values ('tool.html', $1)`, [html]), (error) => error.code === '23514');
  }
});

test('R-CALL-02: a preparation remembers who saved it last', async () => {
  const { id } = await as(shir, 'insert into call_preps (company_id, lead_id) values ($1, $2) returning id', [acme, lead]);
  assert.equal((await one('select updated_by from call_preps where id = $1', [id])).updated_by, shir);
  await as(omer, `update call_preps set state = '{"slide": 3}' where id = $1`, [id]);
  const row = await one('select updated_by, state from call_preps where id = $1', [id]);
  assert.deepEqual(row, { updated_by: omer, state: { slide: 3 } });
});

test('R-CALL-02: the lead of a preparation is a lead of its company, and the state is an object', async () => {
  const other = (await one(`insert into companies (name, industry) values ('Other', 'Food') returning id`)).id;
  await assert.rejects(as(shir, 'insert into call_preps (company_id, lead_id) values ($1, $2)', [other, lead]), /another company/);
  await assert.rejects(as(shir, `insert into call_preps (company_id, state) values ($1, '[]')`, [acme]), (error) => error.code === '23514');
});

test('R-CALL-03: saving during a call does not fill the audit log; the summary is logged', async () => {
  const { id } = await as(shir, 'insert into call_preps (company_id) values ($1) returning id', [acme]);
  const logged = async () => (await db.query(`select action from audit_log where entity = 'call_preps' and entity_id = $1 order by id`, [String(id)])).rows.map((r) => r.action);
  await as(shir, `update call_preps set state = '{"slide": 2}' where id = $1`, [id]);
  assert.deepEqual(await logged(), ['insert']);
  await as(shir, 'update call_preps set summarised_at = now() where id = $1', [id]);
  assert.deepEqual(await logged(), ['insert', 'update']);
});

test('R-CALL-02: a preparation outlives its lead and goes with its company', async () => {
  const company = (await one(`insert into companies (name, industry) values ('Short', 'Food') returning id`)).id;
  const own = (await one(`insert into leads (company_id, origin, target_country, need_type, business_need, status)
    values ($1, 'manual', 'India', 'other', 'x', 'open') returning id`, [company])).id;
  const { id } = await as(shir, 'insert into call_preps (company_id, lead_id) values ($1, $2) returning id', [company, own]);
  await db.query('delete from leads where id = $1', [own]);
  assert.equal((await one('select lead_id from call_preps where id = $1', [id])).lead_id, null);
  await db.query('delete from companies where id = $1', [company]);
  assert.equal(await one('select 1 from call_preps where id = $1', [id]), undefined);
});

// ------------------------------------------------ the meeting on the card (R-CALL-07, R-CALL-08, R-MEET-12)

const newCompany = async (name) => (await one('insert into companies (name, industry) values ($1, $2) returning id', [name, 'Food'])).id;
const newLead = async (company) => (await one(`insert into leads (company_id, origin, target_country, need_type, business_need, status, stage)
  values ($1, 'manual', 'India', 'other', 'x', 'open', 'approach') returning id`, [company])).id;
const schedule = (company, when, leadId = null, kind = 'phone') => as(shir,
  `select id, kind from schedule_meeting(p_title => 'Call', p_scheduled_at => now() + $1::interval, p_company_id => $2, p_lead_id => $3, p_kind => $4)`, [when, company, leadId, kind]);
const prepOf = (id) => one('select meeting_id, summarised_at, updated_at from call_preps where id = $1', [id]);

test('R-MEET-12: a meeting says how it is held; a caller that leaves it out works as before', async () => {
  const company = await newCompany('Kinds');
  const phone = await schedule(company, '1 day');
  assert.equal(phone.kind, 'phone');
  assert.equal((await as(shir, 'select kind from change_meeting(p_meeting_id => $1, p_title => $2)', [phone.id, 'Moved'])).kind, 'phone');
  assert.equal((await as(shir, 'select kind from change_meeting(p_meeting_id => $1, p_kind => $2)', [phone.id, 'in_person'])).kind, 'in_person');
  await assert.rejects(schedule(company, '1 day', null, 'smoke'), (error) => error.code === '23514');
  assert.equal((await as(shir, `select kind from schedule_meeting(p_title => 'Old', p_scheduled_at => now(), p_company_id => $1)`, [company])).kind, null);
});

test('R-CALL-07: a new preparation is about the nearest scheduled meeting, of its lead when it has one', async () => {
  const company = await newCompany('Nearest');
  const [first, second] = [await newLead(company), await newLead(company)];
  const far = await schedule(company, '9 days', first);
  await schedule(company, '1 day', second);
  const near = await schedule(company, '3 days', first);
  const { id } = await as(shir, 'insert into call_preps (company_id, lead_id) values ($1, $2) returning id', [company, first]);
  assert.equal((await prepOf(id)).meeting_id, near.id);
  const chosen = await as(shir, 'insert into call_preps (company_id, lead_id, meeting_id) values ($1, $2, $3) returning id', [company, first, far.id]);
  assert.equal((await prepOf(chosen.id)).meeting_id, far.id);
  await assert.rejects(as(shir, 'insert into call_preps (company_id, meeting_id) values ($1, $2)', [acme, far.id]), /another company/);
});

test('R-CALL-07: the preparation follows the card, and nobody on the call is stopped by it', async () => {
  const company = await newCompany('Follows');
  const own = await newLead(company);
  const { id } = await as(shir, 'insert into call_preps (company_id, lead_id) values ($1, $2) returning id', [company, own]);
  const before = await prepOf(id);
  const meeting = await schedule(company, '1 day', own);
  assert.equal((await prepOf(id)).meeting_id, meeting.id);
  await as(shir, 'select cancel_meeting($1)', [meeting.id]);
  assert.equal((await prepOf(id)).meeting_id, null);
  const again = await schedule(company, '2 days', own);
  await as(shir, `select complete_meeting($1, 'It went well')`, [again.id]);
  const after = await prepOf(id);
  assert.equal(after.meeting_id, again.id);
  assert.ok(after.summarised_at);
  assert.deepEqual(after.updated_at, before.updated_at);
  // Summarised: the next meeting gets a preparation of its own.
  await schedule(company, '5 days', own);
  assert.equal((await prepOf(id)).meeting_id, again.id);
});

test('R-CALL-06: the catalogue has innovation management and the business continuity plan', async () => {
  const { rows } = await db.query(`select code, status from offerings where code in ('IL-14', 'IL-15') order by code`);
  assert.deepEqual(rows, [{ code: 'IL-14', status: 'ready' }, { code: 'IL-15', status: 'ready' }]);
});
