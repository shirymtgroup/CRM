// One status and one owner (migration 20261223000001; docs/rule-inventory.md R-BOARD-10 and R-BOARD-11).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, applyMigration, addMember, asRequest, person } from './helpers.mjs';

const MIGRATION = '20261223000001_one_status_one_owner.sql';
let db;
let shir;
let omer;
let before_;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];

let counter = 0;
async function lead(fields = {}, companyOwner = null) {
  counter += 1;
  const company = await one(`insert into companies (name, industry, country, outreach_owner_id) values ($1, 'Tech', 'Israel', $2) returning id`, [`Sync Co ${counter}`, companyOwner]);
  return addLead(company.id, fields);
}
async function addLead(companyId, fields = {}) {
  const row = { origin: 'manual', status: 'open', stage: 'approach', owner_id: shir, target_country: 'India', need_type: 'other',
    business_need: 'Sync lead', deal_model: 'retainer', ...fields };
  const columns = Object.keys(row);
  return one(`insert into leads (company_id, ${columns.join(', ')}) values ($1, ${columns.map((_, i) => `$${i + 2}`).join(', ')}) returning *`, [companyId, ...Object.values(row)]);
}
async function draft(leadRow, kind, channel, status = 'sent') {
  const contact = await one(`insert into contacts (company_id, full_name, email, department) values ($1, 'P', $2, 'sales') returning id`, [leadRow.company_id, `p${Math.random()}@example.com`]);
  return one(`insert into drafts (company_id, lead_id, contact_id, kind, channel, language, content, status, sent_at, created_by) values ($1, $2, $3, $4, $5, 'en', 'x', $6, case when $6 = 'sent' then now() end, $7) returning *`,
    [leadRow.company_id, leadRow.id, contact.id, kind, channel, status, shir]);
}
const stepOf = async (row) => (await one('select approach_step from leads where id = $1', [row.id])).approach_step;
const companyOwner = async (row) => (await one('select outreach_owner_id from companies where id = $1', [row.company_id])).outreach_owner_id;

before(async () => {
  db = await createDatabase({ stopBefore: MIGRATION });
  shir = await addMember(db, 'shir@example.com', 'Shir');
  omer = await addMember(db, 'omer@example.com', 'Omer');
  before_ = {
    empty: await lead({}), notStarted: await lead({ approach_step: 'not_started' }), reminded: await lead({ approach_step: 'reminder_sent' }),
    untouched: await lead({ approach_step: 'linkedin_sent' }), lost: await lead({ status: 'lost', close_reason: 'no_answer' }),
    review: await lead({ status: 'needs_review', stage: null }), same: await lead({}, shir), other: await lead({ owner_id: omer }, shir),
  };
  await draft(before_.empty, 'first_approach', 'linkedin');
  await draft(before_.notStarted, 'first_approach', 'email');
  await draft(before_.reminded, 'first_approach', 'email');
  await applyMigration(db, MIGRATION);
});

test('the rows out of step are put right once; a later step is never taken back', async () => {
  assert.equal(await stepOf(before_.empty), 'linkedin_sent');
  assert.equal(await stepOf(before_.notStarted), 'email_sent');
  assert.equal(await stepOf(before_.reminded), 'reminder_sent');
  assert.equal(await stepOf(before_.untouched), 'linkedin_sent');
  assert.equal(await companyOwner(before_.empty), shir);
  assert.equal(await companyOwner(before_.lost), shir);
  assert.equal(await companyOwner(before_.other), omer);
  assert.equal(await companyOwner(before_.review), null);
});

test('R-BOARD-10: a draft marked sent moves the approach step of an open lead in the approach', async () => {
  const row = await lead({ approach_step: 'not_started' });
  const first = await draft(row, 'first_approach', 'linkedin', 'approved');
  assert.equal(await stepOf(row), 'not_started');
  await db.query(`update drafts set status = 'sent', sent_at = now() where id = $1`, [first.id]);
  assert.equal(await stepOf(row), 'linkedin_sent');
  await draft(row, 'first_approach', 'email');
  assert.equal(await stepOf(row), 'email_sent');
  await draft(row, 'approach_followup', 'email');
  assert.equal(await stepOf(row), 'reminder_sent');
  await draft(row, 'first_approach', 'linkedin');
  assert.equal(await stepOf(row), 'reminder_sent');
  const meeting = await lead({ stage: 'meeting' });
  await draft(meeting, 'first_approach', 'email');
  assert.equal(await stepOf(meeting), null);
});

test('R-FLOW-27: the step "approved" set by hand is "not started" on the companies board; other steps keep the approach step', async () => {
  const row = await lead({ approach_step: 'reminder_sent' });
  const set = (step) => asRequest(db, person(shir), () => db.query('select set_lead_step($1, $2)', [row.id, step]));
  await set('meeting');
  assert.equal(await stepOf(row), 'reminder_sent');
  await set('approved');
  assert.equal(await stepOf(row), 'not_started');
});

test('R-BOARD-11: the company takes the owner of its current accepted lead, also through assign_lead', async () => {
  const row = await lead({}, omer);
  assert.equal(await companyOwner(row), shir);
  await asRequest(db, person(shir), () => db.query('select assign_lead($1, $2)', [row.id, omer]));
  assert.equal(await companyOwner(row), omer);
});

test('R-BOARD-11: a lead in review, without an owner or no longer current leaves the company as it is', async () => {
  const review = await lead({ status: 'needs_review', stage: null });
  assert.equal(await companyOwner(review), null);
  await db.query(`update leads set status = 'open' where id = $1`, [review.id]);
  assert.equal(await companyOwner(review), shir);
  await addLead(review.company_id, { status: 'lost', close_reason: 'no_answer', owner_id: omer });
  assert.equal(await companyOwner(review), shir);
  await db.query('update leads set owner_id = null where id = $1', [review.id]);
  assert.equal(await companyOwner(review), shir);
});
