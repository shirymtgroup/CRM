// CRM core rules (docs/rule-inventory.md: R-DEAL, R-CO-31..34, R-MEET-06..07), exercised as a signed-in person.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';

let db;
let owner;
let company;
let otherCompany;
let workflow;

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const asOwner = (work) => asRequest(db, person(owner), work);

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  company = (await one(`insert into companies (name, industry) values ('Acme', 'Food') returning id`)).id;
  otherCompany = (await one(`insert into companies (name, industry) values ('Other', 'Tech') returning id`)).id;
  workflow = (await one(`insert into workflows (name_he, name_en, stages) values ('א', 'A', '["meeting","research","outreach"]') returning id`)).id;
});

test('workflow stages are known, unique and stored in the fixed order', async () => {
  assert.deepEqual((await one(`select stages from workflows where id = $1`, [workflow])).stages, ['research', 'outreach', 'meeting']);
  await assert.rejects(db.query(`insert into workflows (name_he, name_en, stages) values ('ב', 'B', '[]')`), /at least one stage/);
  await assert.rejects(db.query(`insert into workflows (name_he, name_en, stages) values ('ב', 'B', '["research","nonsense"]')`), /known stages/);
  await assert.rejects(db.query(`insert into workflows (name_he, name_en, stages) values ('ב', 'B', '["call","call"]')`), /twice/);
});

test('a new deal starts open at the first stage of its workflow and belongs to its creator', async () => {
  await asOwner(async () => {
    const deal = await one(`insert into deals (company_id, workflow_id, title, deal_model) values ($1, $2, 'Deal', 'retainer') returning *`, [company, workflow]);
    assert.equal(deal.stage, 'research');
    assert.equal(deal.status, 'open');
    assert.equal(deal.owner_id, owner);
  });
});

test('a deal cannot be created on an inactive workflow or at a stage outside its workflow', async () => {
  const inactive = (await one(`insert into workflows (name_he, name_en, stages, active) values ('ג', 'C', '["research"]', false) returning id`)).id;
  await asOwner(async () => {
    await assert.rejects(db.query(`insert into deals (company_id, workflow_id, title, deal_model) values ($1, $2, 'D', 'retainer')`, [company, inactive]), /inactive workflow/);
    await assert.rejects(db.query(`insert into deals (company_id, workflow_id, title, stage, deal_model) values ($1, $2, 'D', 'contract', 'retainer')`, [company, workflow]), /not part of this deal's workflow/);
    await assert.rejects(db.query(`insert into deals (company_id, workflow_id, title, deal_model) values ($1, $2, '', 'retainer')`, [company, workflow]), /deals_text_limits/);
  });
});

test('a stage change is timed and written to the timeline; other edits are not', async () => {
  await asOwner(async () => {
    const deal = await one(`insert into deals (company_id, workflow_id, title, deal_model, stage_changed_at) values ($1, $2, 'Staged', 'retainer', '2026-01-01') returning id`, [company, workflow]);
    await db.query(`update deals set title = 'Renamed' where id = $1`, [deal.id]);
    assert.equal(Number((await one(`select count(*) as n from activities where deal_id = $1`, [deal.id])).n), 0);
    const moved = await one(`update deals set stage = 'meeting' where id = $1 returning stage_changed_at > '2026-06-01' as timed`, [deal.id]);
    assert.equal(moved.timed, true);
    const note = await one(`select channel, direction, summary, user_id from activities where deal_id = $1`, [deal.id]);
    assert.deepEqual(note, { channel: 'note', direction: 'internal', summary: 'stage: research → meeting', user_id: owner });
    await assert.rejects(db.query(`update deals set stage = 'proposal' where id = $1`, [deal.id]), /not part of this deal's workflow/);
  });
});

test('closing sets the closed time; reopening clears everything about the closing', async () => {
  await asOwner(async () => {
    const deal = await one(`insert into deals (company_id, workflow_id, title, deal_model) values ($1, $2, 'Closing', 'retainer') returning id`, [company, workflow]);
    const lost = await one(`update deals set status = 'lost', close_reason = 'no_answer', close_note = 'n' where id = $1 returning closed_at`, [deal.id]);
    assert.ok(lost.closed_at);
    const open = await one(`update deals set status = 'open' where id = $1 returning closed_at, close_reason, close_note, stage`, [deal.id]);
    assert.deepEqual(open, { closed_at: null, close_reason: null, close_note: null, stage: 'research' });
    await assert.rejects(db.query(`update deals set status = 'won', close_reason = 'other' where id = $1`, [deal.id]), /won deal has no close reason/);
  });
});

test('a stage cannot leave a workflow while an open deal is in it', async () => {
  await assert.rejects(db.query(`update workflows set stages = '["outreach","meeting"]' where id = $1`, [workflow]), /open deal is in it/);
});

test('an activity must match its company, and moves the deal clock forward only', async () => {
  await asOwner(async () => {
    const deal = await one(`insert into deals (company_id, workflow_id, title, deal_model, last_activity_at) values ($1, $2, 'Clock', 'retainer', '2026-06-01T00:00:00Z') returning id`, [company, workflow]);
    const contact = await one(`insert into contacts (company_id, full_name, department) values ($1, 'Elsewhere', 'sales') returning id`, [otherCompany]);
    const log = (extra, values) => db.query(`insert into activities (company_id, channel, direction, summary, occurred_at${extra}) values ($1, 'phone', 'outbound', 'call', $2${values})`, [company, '2026-07-01T00:00:00Z']);
    await assert.rejects(db.query(`insert into activities (company_id, deal_id, channel, direction, summary, occurred_at) values ($1, $2, 'phone', 'outbound', 'x', now())`, [otherCompany, deal.id]), /deal of an activity/);
    await assert.rejects(log(', contact_id', `, ${contact.id}`), /contact of an activity/);
    await log(', deal_id', `, ${deal.id}`);
    assert.equal((await one(`select last_activity_at = '2026-07-01T00:00:00Z' as moved from deals where id = $1`, [deal.id])).moved, true);
    await db.query(`insert into activities (company_id, deal_id, channel, direction, summary, occurred_at) values ($1, $2, 'phone', 'outbound', 'old call', '2026-01-01T00:00:00Z')`, [company, deal.id]);
    assert.equal((await one(`select last_activity_at = '2026-07-01T00:00:00Z' as kept from deals where id = $1`, [deal.id])).kept, true);
  });
});

test('a contact is verified only with a source; the database sets who and when', async () => {
  await asOwner(async () => {
    await assert.rejects(db.query(`insert into contacts (company_id, full_name, department, verified) values ($1, 'No Source', 'sales', true)`, [company]), /only with a source/);
    const made = await one(
      `insert into contacts (company_id, full_name, department, verified, verified_source, verified_by, verified_at)
       values ($1, 'Noa', 'sales', true, 'LinkedIn', null, '2001-01-01') returning id, verified_by, verified_at > '2026-01-01' as recent`, [company]);
    assert.equal(made.verified_by, owner);
    assert.equal(made.recent, true);

    // Saving the form again is not a new role check.
    await db.query(`update contacts set verified_at = '2026-02-02T00:00:00Z' where id = $1`, [made.id]);
    const before = (await one(`select verified_at from contacts where id = $1`, [made.id])).verified_at;
    await db.query(`update contacts set job_title = 'CEO', verified = true, verified_source = 'LinkedIn' where id = $1`, [made.id]);
    assert.deepEqual((await one(`select verified_at from contacts where id = $1`, [made.id])).verified_at, before);

    // A changed source, or an explicit role check, is.
    await db.query(`update contacts set verified_source = 'Company site' where id = $1`, [made.id]);
    const changed = (await one(`select verified_at from contacts where id = $1`, [made.id])).verified_at;
    assert.notDeepEqual(changed, before);
    await db.query(`select pg_sleep(0.01)`);
    const checked = await one(`select (public.check_contact_role($1, 'Company site')).verified_at as at`, [made.id]);
    assert.ok(checked.at > changed);

    const cleared = await one(`update contacts set verified = false where id = $1 returning verified_source, verified_by, verified_at`, [made.id]);
    assert.deepEqual(cleared, { verified_source: null, verified_by: null, verified_at: null });
    await assert.rejects(db.query(`select public.check_contact_role(999999, 'x')`), /was not found/);
  });
});

test('an agent cannot confirm a role', async () => {
  const contact = await one(`insert into contacts (company_id, full_name, department) values ($1, 'Agent Target', 'sales') returning id`, [company]);
  await asRequest(db, agent(owner), async () => {
    await assert.rejects(db.query(`select public.check_contact_role($1, 'x')`, [contact.id]), /Only a signed-in person/);
  });
  await asRequest(db, null, async () => {
    await assert.rejects(db.query(`select public.check_contact_role($1, 'x')`, [contact.id]), /permission denied/);
  });
});

test('a meeting deal must match the company, and a summarised meeting is final', async () => {
  await asOwner(async () => {
    const deal = await one(`insert into deals (company_id, workflow_id, title, deal_model) values ($1, $2, 'Meet', 'retainer') returning id`, [company, workflow]);
    await assert.rejects(db.query(`insert into meetings (company_id, deal_id, title, scheduled_at) values ($1, $2, 'M', now())`, [otherCompany, deal.id]), /must belong to the meeting's company/);
    const meeting = await one(`insert into meetings (company_id, deal_id, title, scheduled_at) values ($1, $2, 'M', now()) returning id`, [company, deal.id]);
    await db.query(`update meetings set title = 'Moved' where id = $1`, [meeting.id]);
    await db.query(`update meetings set status = 'done', summary = 's' where id = $1`, [meeting.id]);
    await assert.rejects(db.query(`update meetings set title = 'Again' where id = $1`, [meeting.id]), /cannot be changed/);
  });
});
