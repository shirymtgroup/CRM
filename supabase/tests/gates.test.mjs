// Lead gate functions (docs/rule-inventory.md: R-REV-04..17, R-DEAL-11..13, R-EXC-04), called as a signed-in person.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';

let db;
let owner;
let template;
let n = 0;

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const asOwner = (work) => asRequest(db, person(owner), work);

/** A fresh company with one lead waiting for review. */
async function newLead({ withOwner = true, opened = false } = {}) {
  n += 1;
  const company = (await one(`insert into companies (name, industry, origin) values ($1, 'Food', 'research') returning id`, [`Acme ${n} Ltd.`])).id;
  const source = (await one(`insert into evidence_sources (url, kind) values ($1, 'web') returning id`, [`https://example.com/${n}`])).id;
  const lead = (await one(
    `insert into leads (company_id, origin, search_template_id, owner_id, relationship_role, target_country, need_type, business_need,
       evidence_source_id, evidence_date, evidence_quote, status, opened_at)
     values ($1, 'research', $2, $3, 'client', 'India', 'sourcing', 'Needs a distributor', $4, '2026-11-01', 'quote', 'needs_review', $5) returning id`,
    [company, template, withOwner ? owner : null, source, opened ? '2026-12-01T00:00:00Z' : null])).id;
  return { company, lead };
}

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Dana');
  template = (await one(`insert into search_templates (code, name, default_deal_model) values ('IN1', 'India', 'commission') returning id`)).id;
});

test('the name key matches the shared rules package', async () => {
  const key = async (name) => (await one(`select private.name_key($1) as k`, [name])).k;
  assert.equal(await key('Acme Foods Ltd.'), 'acme foods');
  assert.equal(await key('אקמה בע"מ'), 'אקמה');
  assert.equal(await key('Acme-Tech (Demo) Group'), 'acme tech');
});

test('the old gate functions are gone', async () => {
  const { rows } = await db.query(`select proname from pg_proc where proname in ('decide_lead_card', 'close_lead_card', 'reopen_lead_card', 'open_default_deal')`);
  assert.deepEqual(rows, []);
});

test('accept: open at the first stage, template model, who and when, one timeline note, outreach owner', async () => {
  const { company, lead } = await newLead({ opened: true });
  await asOwner(async () => {
    const decided = await one(`select * from public.decide_lead($1, 'accept', null, 'looks right')`, [lead]);
    assert.equal(decided.status, 'open');
    assert.equal(decided.stage, 'approach');
    assert.equal(decided.deal_model, 'commission');
    assert.equal(decided.owner_id, owner);
    assert.equal(decided.decided_by, owner);
    assert.ok(decided.decided_at);
    assert.ok(decided.stage_changed_at);
    assert.ok(decided.last_activity_at);
    assert.ok(decided.review_seconds > 0);
    const notes = (await db.query(`select summary, lead_id from activities where company_id = $1 order by id`, [company])).rows;
    assert.equal(notes.length, 1);
    assert.match(notes[0].summary, /^Lead accepted \(IN1\): Needs a distributor\nEvidence: https:\/\/example\.com\/\d+\nlooks right$/);
    assert.equal(notes[0].lead_id, lead);
    assert.equal((await one(`select outreach_owner_id from companies where id = $1`, [company])).outreach_owner_id, owner);
    assert.equal((await one(`select count(*)::int as n from leads where company_id = $1`, [company])).n, 1);
    await assert.rejects(db.query(`select public.decide_lead($1, 'reject', 'duplicate')`, [lead]), /already decided/);
    await assert.rejects(db.query(`select public.decide_lead(999999, 'accept')`), /was not found/);
  });
});

test('accept without a template default uses a retainer', async () => {
  const { lead } = await newLead();
  await db.query(`update leads set search_template_id = null where id = $1`, [lead]);
  await asOwner(async () => {
    const decided = await one(`select deal_model, owner_id, stage from public.decide_lead($1, 'accept')`, [lead]);
    assert.deepEqual(decided, { deal_model: 'retainer', owner_id: owner, stage: 'approach' });
    const note = await one(`select summary from activities where lead_id = $1`, [lead]);
    assert.match(note.summary, /^Lead accepted: Needs a distributor\nEvidence: /);
  });
});

test('R-REV-02: a lead without an owner cannot be decided; assign_lead gives it one', async () => {
  const { lead } = await newLead({ withOwner: false });
  await db.query(`update leads set status = 'manual_assignment' where id = $1`, [lead]);
  const other = await addMember(db, 'other@example.com', 'Avi');
  await asOwner(async () => {
    for (const [decision, reason, note] of [['accept', null, null], ['verify', null, 'check'], ['defer', null, 'later'], ['reject', 'duplicate', null]]) {
      await assert.rejects(db.query(`select public.decide_lead($1, $2, $3, $4)`, [lead, decision, reason, note]), /Assign an owner before deciding/);
    }
    await assert.rejects(db.query(`select public.assign_lead($1, null)`, [lead]), /must be a listed person/);
    await assert.rejects(db.query(`select public.assign_lead($1, '00000000-0000-0000-0000-00000000dead')`, [lead]), /must be a listed person/);
    await assert.rejects(db.query(`select public.assign_lead(999999, $1)`, [owner]), /was not found/);
    const assigned = await one(`select status, owner_id from public.assign_lead($1, $2)`, [lead, other]);
    assert.deepEqual(assigned, { status: 'needs_review', owner_id: other });
    // Any status: an accepted lead changes hands and stays open.
    await db.query(`select public.decide_lead($1, 'accept')`, [lead]);
    const moved = await one(`select status, owner_id from public.assign_lead($1, $2)`, [lead, owner]);
    assert.deepEqual(moved, { status: 'open', owner_id: owner });
  });
  const details = (await db.query(`select detail from audit_log where entity = 'leads' and entity_id = $1 and action = 'update' order by id`, [String(lead)])).rows.map((r) => r.detail);
  assert.ok(details.includes('owner_id, status | status: manual_assignment -> needs_review'), details.join('\n'));
});

test('accept keeps a stage and model the lead already had', async () => {
  const { lead } = await newLead();
  await db.query(`update leads set stage = 'meeting', deal_model = 'brokerage_fee' where id = $1`, [lead]);
  await asOwner(async () => {
    const decided = await one(`select stage, deal_model from public.decide_lead($1, 'accept')`, [lead]);
    assert.deepEqual(decided, { stage: 'meeting', deal_model: 'brokerage_fee' });
  });
});

test('reject needs a reason (and a note for "other") and excludes the company once', async () => {
  const { company, lead } = await newLead();
  await asOwner(async () => {
    await assert.rejects(db.query(`select public.decide_lead($1, 'reject')`, [lead]), /needs a reason/);
    await assert.rejects(db.query(`select public.decide_lead($1, 'reject', 'other')`, [lead]), /needs a note/);
    await assert.rejects(db.query(`select public.decide_lead($1, 'accept', 'duplicate')`, [lead]), /only when rejecting/);
    await assert.rejects(db.query(`select public.decide_lead($1, 'maybe')`, [lead]), /must be accept/);
    await assert.rejects(db.query(`select public.decide_lead($1, 'reject', 'other', $2)`, [lead, 'x'.repeat(1001)]), /at most 1,000/);
    const decided = await one(`select * from public.decide_lead($1, 'reject', 'wrong_market', 'sells only locally')`, [lead]);
    assert.equal(decided.status, 'rejected');
    assert.equal(decided.stage, null);
    assert.equal(decided.review_seconds, null);
    const excluded = (await db.query(`select kind, name_key, reason, created_by from exclusions where company_id = $1`, [company])).rows;
    assert.equal(excluded.length, 1);
    assert.equal(excluded[0].kind, 'company');
    assert.match(excluded[0].name_key, /^acme \d+$/);
    assert.equal(excluded[0].reason, 'sells only locally');
    assert.equal(excluded[0].created_by, owner);
  });
});

test('defer and verify need a note and leave a task for the owner', async () => {
  const deferred = await newLead();
  const verified = await newLead();
  await asOwner(async () => {
    await assert.rejects(db.query(`select public.decide_lead($1, 'defer')`, [deferred.lead]), /needs a note/);
    await assert.rejects(db.query(`select public.decide_lead($1, 'defer', null, 'later', current_date)`, [deferred.lead]), /after today/);
    await assert.rejects(db.query(`select public.decide_lead($1, 'verify', null, 'check', current_date + 5)`, [verified.lead]), /only when deferring/);
    const lead = await one(`select status, defer_until = (now() at time zone 'utc')::date + 90 as in_90 from public.decide_lead($1, 'defer', null, 'budget next year')`, [deferred.lead]);
    assert.deepEqual(lead, { status: 'deferred', in_90: true });
    const comeBack = await one(`select description, assignee_id, lead_id, due_date = (now() at time zone 'utc')::date + 90 as due from tasks where company_id = $1`, [deferred.company]);
    assert.deepEqual(comeBack, { description: 'Come back (deferred): Needs a distributor – budget next year', assignee_id: owner, lead_id: deferred.lead, due: true });

    await db.query(`select public.decide_lead($1, 'verify', null, 'call the CEO')`, [verified.lead]);
    const check = await one(`select description, assignee_id, due_date = (now() at time zone 'utc')::date + 7 as due from tasks where company_id = $1`, [verified.company]);
    assert.deepEqual(check, { description: 'Verify: call the CEO', assignee_id: owner, due: true });
    // A lead set aside can be decided later.
    assert.equal((await one(`select status from public.decide_lead($1, 'accept')`, [verified.lead])).status, 'open');
  });
});

test('R-REV-20: the next decision closes the task the last one opened, through every gate, and no other task', async () => {
  const openTasks = async (lead) => (await db.query(`select description from tasks where lead_id = $1 and not done order by id`, [lead])).rows.map((row) => row.description);
  const accepts = {
    decide_lead: ({ lead }) => db.query(`select public.decide_lead($1, 'accept')`, [lead]),
    set_lead_step: ({ lead }) => db.query(`select public.set_lead_step($1, 'approved')`, [lead]),
    set_tracker_status: ({ company }) => db.query(`select public.set_tracker_status($1, 'not_started')`, [company]),
  };
  for (const [gate, accept] of Object.entries(accepts)) {
    const made = await newLead();
    await asOwner(async () => {
      await db.query(`insert into tasks (company_id, lead_id, description, assignee_id) values ($1, $2, 'Prepare a deck', $3)`, [made.company, made.lead, owner]);
      await db.query(`select public.decide_lead($1, 'verify', null, 'who decides')`, [made.lead]);
      await db.query(`select public.decide_lead($1, 'defer', null, 'next year')`, [made.lead]);
      assert.deepEqual(await openTasks(made.lead), ['Prepare a deck', 'Come back (deferred): Needs a distributor – next year'], gate);
      await accept(made);
      assert.deepEqual(await openTasks(made.lead), ['Prepare a deck'], gate);
    });
  }
});

test('closing: only open leads, lost needs a reason, the company may join the exclusion list', async () => {
  const waiting = await newLead();
  const lost = await newLead();
  const won = await newLead();
  await asOwner(async () => {
    await assert.rejects(db.query(`select public.close_lead($1, 'won')`, [waiting.lead]), /Only an accepted lead/);
    await db.query(`select public.decide_lead($1, 'accept')`, [lost.lead]);
    await db.query(`select public.decide_lead($1, 'accept')`, [won.lead]);
    await db.query(`update leads set stage = 'quote' where id = $1`, [lost.lead]);
    await assert.rejects(db.query(`select public.close_lead($1, 'lost')`, [lost.lead]), /needs a reason/);
    await assert.rejects(db.query(`select public.close_lead($1, 'won', 'other')`, [won.lead]), /no close reason/);
    await assert.rejects(db.query(`select public.close_lead($1, 'paused')`, [won.lead]), /won or lost/);

    const closed = await one(`select status, stage, close_reason, close_note, closed_at from public.close_lead($1, 'lost', 'no_answer', 'three tries')`, [lost.lead]);
    assert.equal(closed.status, 'lost');
    assert.equal(closed.stage, 'quote');
    assert.equal(closed.close_reason, 'no_answer');
    assert.equal(closed.close_note, 'three tries');
    assert.ok(closed.closed_at);
    assert.equal((await one(`select count(*)::int as n from exclusions where company_id = $1`, [lost.company])).n, 0);
    const last = await one(`select summary, lead_id from activities where company_id = $1 order by id desc limit 1`, [lost.company]);
    assert.deepEqual(last, { summary: 'Closed: lost (no_answer) – three tries', lead_id: lost.lead });
    await assert.rejects(db.query(`select public.close_lead($1, 'won')`, [lost.lead]), /already closed/);

    const reopened = await one(`select status, stage, close_reason, close_note, closed_at from public.reopen_lead($1)`, [lost.lead]);
    assert.deepEqual(reopened, { status: 'open', stage: 'quote', close_reason: null, close_note: null, closed_at: null });
    assert.equal((await one(`select summary from activities where company_id = $1 order by id desc limit 1`, [lost.company])).summary, 'Reopened');
    await assert.rejects(db.query(`select public.reopen_lead($1)`, [lost.lead]), /Only a closed company/);
    await assert.rejects(db.query(`select public.reopen_lead($1)`, [waiting.lead]), /Only a closed company/);

    await db.query(`select public.close_lead($1, 'lost', 'not_relevant')`, [lost.lead]);
    assert.equal((await one(`select reason from exclusions where company_id = $1`, [lost.company])).reason, 'not_relevant');
    // Excluding twice changes nothing (R-EXC-04).
    await db.query(`select public.reopen_lead($1)`, [lost.lead]);
    await db.query(`select public.close_lead($1, 'lost', 'not_relevant', 'again')`, [lost.lead]);
    assert.deepEqual(await one(`select count(*)::int as n, min(reason) as reason from exclusions where company_id = $1`, [lost.company]), { n: 1, reason: 'not_relevant' });

    assert.equal((await one(`select status from public.close_lead($1, 'won', null, 'signed')`, [won.lead])).status, 'won');
    assert.equal((await one(`select count(*)::int as n from exclusions where company_id = $1`, [won.company])).n, 0);
  });
});

test('"do not suggest again" excludes the company whatever the reason', async () => {
  const { company, lead } = await newLead();
  await asOwner(async () => {
    await db.query(`select public.decide_lead($1, 'accept')`, [lead]);
    await db.query(`select public.close_lead($1, 'lost', 'not_interested', 'asked us to stop', true)`, [lead]);
    assert.equal((await one(`select reason from exclusions where company_id = $1`, [company])).reason, 'asked us to stop');
  });
});

test('decisions, closing and reopening are audited', async () => {
  const { lead } = await newLead();
  await asOwner(async () => {
    await db.query(`select public.decide_lead($1, 'accept')`, [lead]);
    await db.query(`select public.close_lead($1, 'won')`, [lead]);
    await db.query(`select public.reopen_lead($1)`, [lead]);
  });
  const details = (await db.query(`select detail from audit_log where entity = 'leads' and entity_id = $1 and action = 'update' order by id`, [String(lead)])).rows.map((r) => r.detail);
  assert.ok(details.some((d) => /status: needs_review -> open \| stage: none -> approach$/.test(d)));
  assert.ok(details.some((d) => /status: open -> won/.test(d)));
  assert.ok(details.some((d) => /status: won -> open/.test(d)));
});

test('an agent and a signed-out request cannot decide, close, reopen or assign', async () => {
  const { lead } = await newLead();
  await asRequest(db, agent(owner), async () => {
    await assert.rejects(db.query(`select public.assign_lead($1, $2)`, [lead, owner]), /Only a signed-in person/);
    await assert.rejects(db.query(`select public.decide_lead($1, 'accept')`, [lead]), /Only a signed-in person/);
    await assert.rejects(db.query(`select public.close_lead($1, 'won')`, [lead]), /Only a signed-in person/);
    await assert.rejects(db.query(`select public.reopen_lead($1)`, [lead]), /Only a signed-in person/);
  });
  await asRequest(db, null, async () => {
    await assert.rejects(db.query(`select public.assign_lead($1, $2)`, [lead, owner]), /permission denied/);
    await assert.rejects(db.query(`select public.decide_lead($1, 'accept')`, [lead]), /permission denied/);
    await assert.rejects(db.query(`select public.close_lead($1, 'won')`, [lead]), /permission denied/);
    await assert.rejects(db.query(`select public.reopen_lead($1)`, [lead]), /permission denied/);
  });
  assert.equal((await one(`select status from leads where id = $1`, [lead])).status, 'needs_review');
});
