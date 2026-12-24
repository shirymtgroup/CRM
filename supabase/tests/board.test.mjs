// The companies board (migration 20261220000001; docs/rule-inventory.md R-BOARD-01..09): the tracker columns of a
// company, the approach step of a lead, the SQL copy of boardStatus and the gate set_tracker_status. The SQL copy and the
// gate are checked against packages/domain/src/tracker.ts, the contract of the board.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';
import { boardStatus, currentLead, trackerFields, TRACKER_STATUSES, APPROACH_STEPS, REAPPROACH } from '../../packages/domain/src/tracker.ts';

let db;
let owner;
let colleague;
let template;  // search template SH1 with default deal model commission
const stranger = '00000000-0000-0000-0000-0000000000ff';

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const asOwner = (work) => asRequest(db, person(owner), work);
const asAgent = (work) => asRequest(db, agent(owner), work);
const DENIED = /permission denied/;

let counter = 0;
const newCompany = async (fields = {}) => {
  counter += 1;
  return one(`insert into companies (name, industry, country, outreach_owner_id) values ($1, 'Tech', 'Israel', $2) returning *`,
    [fields.name ?? `Board Co ${counter}`, fields.outreachOwner ?? null]);
};
/** A lead of the company made the way the old data and the import make them; `fields` overrides any column. */
const newLead = async (companyId, fields = {}) => {
  const row = { origin: 'manual', status: 'open', stage: 'approach', owner_id: owner, target_country: 'India', need_type: 'other',
    business_need: 'Board lead', deal_model: 'retainer', ...fields };
  const columns = Object.keys(row);
  return one(`insert into leads (company_id, ${columns.join(', ')}) values ($1, ${columns.map((_, i) => `$${i + 2}`).join(', ')}) returning *`,
    [companyId, ...Object.values(row)]);
};
const setStatus = (companyId, status, note = null, claims = person(owner)) =>
  asRequest(db, claims, () => one('select * from set_tracker_status($1, $2, $3)', [companyId, status, note]));
const sqlBoardStatus = async (lead) =>
  (await one('select private.board_status($1, $2, $3, $4) as s', [lead.status, lead.stage, lead.close_reason, lead.approach_step])).s;
const activities = (leadId) => all(`select channel, direction, summary, user_id from activities where lead_id = $1 order by id`, [leadId]);

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  colleague = await addMember(db, 'colleague@example.com', 'Colleague');
  template = (await one(`insert into search_templates (code, name, default_deal_model) values ('SH1', 'SHEPHA 1', 'commission') returning id`)).id;
});

test('R-BOARD-02: the SQL board status is boardStatus of packages/domain for every status, stage, close reason and step', async () => {
  const statuses = ['needs_review', 'manual_assignment', 'verify', 'deferred', 'rejected', 'open', 'won', 'lost', 'unknown', null];
  const stages = [null, 'approach', 'meeting', 'quote', 'unknown'];
  const reasons = [null, 'no_answer', 'not_interested', 'not_relevant', 'other'];
  const steps = [null, ...APPROACH_STEPS, 'unknown'];
  let checked = 0;
  for (const status of statuses) for (const stage of stages) for (const close_reason of reasons) for (const approach_step of steps) {
    const lead = { status, stage, close_reason, approach_step };
    assert.equal(await sqlBoardStatus(lead), boardStatus(lead), JSON.stringify(lead));
    checked += 1;
  }
  assert.equal(checked, 10 * 5 * 5 * steps.length);
});

test('R-BOARD-03: each of the eleven statuses from an open lead applies trackerFields, and reads back as itself', async () => {
  for (const status of TRACKER_STATUSES) {
    const company = await newCompany();
    const before = await newLead(company.id, { stage: 'meeting', approach_step: 'email_sent', search_template_id: template });
    const lead = await setStatus(company.id, status);
    const fields = trackerFields(status);
    assert.equal(lead.id, before.id, status);
    assert.equal(lead.status, fields.status, status);
    assert.equal(lead.stage, fields.stage ?? 'meeting', status);                  // null = kept
    assert.equal(lead.approach_step, fields.approach_step ?? 'email_sent', status); // null = kept
    assert.equal(lead.close_reason, fields.close_reason, status);
    assert.equal(lead.closed_at === null, fields.status === 'open', status);
    assert.equal(lead.deal_model, 'retainer', status);   // kept: it had one
    assert.equal(lead.decided_by, null, status);         // it was accepted already
    assert.equal(boardStatus(lead), status, status);
    assert.equal(await sqlBoardStatus(lead), status, status);
  }
});

test('R-BOARD-03: a closed lead reopens with nothing left of the closing; a lost one keeps its closing time and note', async () => {
  const company = await newCompany();
  const lead = await newLead(company.id, { status: 'lost', close_reason: 'no_answer', close_note: 'Nobody answered', stage: 'quote' });
  const closedAt = lead.closed_at;
  assert.ok(closedAt);

  const other = await setStatus(company.id, 'not_relevant');
  assert.deepEqual([other.status, other.close_reason, other.close_note, other.stage], ['lost', 'not_relevant', 'Nobody answered', 'quote']);
  assert.equal(other.closed_at.toISOString(), closedAt.toISOString());
  const noted = await setStatus(company.id, 'not_interested', 'They said no');
  assert.deepEqual([noted.close_reason, noted.close_note], ['not_interested', 'They said no']);

  const reopened = await setStatus(company.id, 'email_sent');
  assert.deepEqual([reopened.status, reopened.stage, reopened.approach_step, reopened.close_reason, reopened.close_note, reopened.closed_at],
    ['open', 'approach', 'email_sent', null, null, null]);

  const lost = await setStatus(company.id, 'no_answer', 'Two reminders');
  assert.ok(lost.closed_at > closedAt);
  assert.deepEqual([lost.status, lost.close_reason, lost.close_note, lost.stage, lost.approach_step],
    ['lost', 'no_answer', 'Two reminders', 'approach', 'email_sent']);

  const won = await newCompany();
  await newLead(won.id, { status: 'won', stage: 'quote' });
  const back = await setStatus(won.id, 'meeting');
  assert.deepEqual([back.status, back.stage, back.closed_at], ['open', 'meeting', null]);
});

test('R-BOARD-04: a lead in review, deferred or rejected is accepted by hand: owner, deal model, decided by and at', async () => {
  for (const status of ['needs_review', 'manual_assignment', 'verify', 'deferred', 'rejected']) {
    const company = await newCompany();
    const before = await newLead(company.id, {
      status, stage: null, deal_model: null, owner_id: status === 'manual_assignment' ? null : colleague, search_template_id: template,
      decision_reason: status === 'rejected' ? 'wrong_market' : null, decision_note: 'Earlier note',
      defer_until: status === 'deferred' ? '2027-03-01' : null,
      decided_by: ['deferred', 'rejected', 'verify'].includes(status) ? colleague : null,
      decided_at: ['deferred', 'rejected', 'verify'].includes(status) ? '2026-11-01T00:00:00Z' : null,
    });
    const lead = await setStatus(company.id, 'linkedin_sent');
    assert.equal(lead.id, before.id, status);
    assert.deepEqual([lead.status, lead.stage, lead.approach_step, lead.deal_model], ['open', 'approach', 'linkedin_sent', 'commission'], status);
    assert.equal(lead.owner_id, status === 'manual_assignment' ? owner : colleague, status);
    assert.equal(lead.decided_by, owner, status);
    assert.ok(Date.now() - lead.decided_at.getTime() < 60_000, status);
    assert.deepEqual([lead.decision_reason, lead.defer_until, lead.decision_note], [null, null, 'Earlier note'], status);
  }
  // A lead closed straight from review keeps a stage and gets a deal model too.
  const company = await newCompany();
  await newLead(company.id, { status: 'needs_review', stage: null, deal_model: null });
  const lost = await setStatus(company.id, 'not_relevant');
  assert.deepEqual([lost.status, lost.stage, lost.deal_model, lost.close_reason, lost.decided_by], ['lost', 'approach', 'retainer', 'not_relevant', owner]);
});

test('R-BOARD-05: a company without a lead gets one made by hand, owned by its outreach owner, else by the caller', async () => {
  const company = await newCompany({ name: 'Leadless Ltd', outreachOwner: colleague });
  const lead = await setStatus(company.id, 'meeting', 'Met at the fair');
  assert.deepEqual(
    [lead.company_id, lead.origin, lead.status, lead.stage, lead.approach_step, lead.owner_id, lead.relationship_role, lead.target_country,
      lead.need_type, lead.business_need, lead.deal_model, lead.decided_by],
    [company.id, 'manual', 'open', 'meeting', null, colleague, 'unknown', 'Unknown', 'other', 'Leadless Ltd', 'retainer', null]);
  assert.ok(lead.stage_changed_at && lead.last_activity_at);
  assert.equal((await one('select count(*)::int n from leads where company_id = $1', [company.id])).n, 1);
  // Only the board's own note: the lead was made at its stage, so there is no "stage:" note.
  assert.deepEqual((await activities(lead.id)).map((a) => a.summary), ['Status set on the board: meeting – Met at the fair']);

  const mine = await newCompany();
  const lost = await setStatus(mine.id, 'not_interested');
  assert.deepEqual([lost.owner_id, lost.status, lost.stage, lost.close_reason], [owner, 'lost', 'approach', 'not_interested']);
  assert.ok(lost.closed_at);

  // Even "not started" on a company without a lead makes the lead and writes the note.
  const fresh = await newCompany();
  const started = await setStatus(fresh.id, 'not_started');
  assert.deepEqual([started.status, started.stage, started.approach_step], ['open', 'approach', 'not_started']);
  assert.equal((await activities(started.id)).length, 1);
});

test('R-BOARD-09: the current lead is the newest open lead, else the newest lead', async () => {
  const company = await newCompany();
  const oldOpen = await newLead(company.id, { created_at: '2026-01-01T00:00:00Z' });
  const newOpen = await newLead(company.id, { created_at: '2026-02-01T00:00:00Z' });
  const newerLost = await newLead(company.id, { status: 'lost', close_reason: 'other', created_at: '2026-03-01T00:00:00Z' });
  assert.equal((await setStatus(company.id, 'proposal')).id, newOpen.id);
  assert.deepEqual((await one('select stage from leads where id = $1', [oldOpen.id])).stage, 'approach');
  assert.deepEqual((await one('select status from leads where id = $1', [newerLost.id])).status, 'lost');

  const closed = await newCompany();
  await newLead(closed.id, { status: 'lost', close_reason: 'other', created_at: '2026-01-01T00:00:00Z' });
  const newestClosed = await newLead(closed.id, { status: 'rejected', stage: null, deal_model: null, created_at: '2026-02-01T00:00:00Z' });
  assert.equal((await setStatus(closed.id, 'email_sent')).id, newestClosed.id);

  // Two leads made at the same moment (one import, one transaction): the gate and currentLead both take the higher id.
  const tied = await newCompany();
  const first = await newLead(tied.id, { created_at: '2026-04-01T00:00:00Z' });
  const second = await newLead(tied.id, { created_at: '2026-04-01T00:00:00Z' });
  const rows = await all('select id::int, status, created_at::text from leads where company_id = $1 order by id', [tied.id]);
  assert.equal(currentLead(rows).id, second.id);
  assert.equal(currentLead([...rows].reverse()).id, second.id);
  assert.equal((await setStatus(tied.id, 'meeting')).id, second.id);
  assert.equal((await one('select stage from leads where id = $1', [first.id])).stage, 'approach');
});

test('R-BOARD-06: the message statuses are outbound activities; reminders use the channel of the last message', async () => {
  const company = await newCompany();
  const lead = await newLead(company.id);
  await setStatus(company.id, 'linkedin_sent');
  await setStatus(company.id, 'reminder_sent', 'Second nudge');
  await setStatus(company.id, 'email_sent');
  await setStatus(company.id, 'reminder_sent');
  await setStatus(company.id, 'reminder_sent', 'Still waiting');   // same status with a note: a note, not another message
  await setStatus(company.id, 'meeting');
  assert.deepEqual(await activities(lead.id), [
    { channel: 'linkedin', direction: 'outbound', summary: 'LinkedIn message sent (set on the board)', user_id: owner },
    { channel: 'linkedin', direction: 'outbound', summary: 'Reminder sent (set on the board) – Second nudge', user_id: owner },
    { channel: 'email', direction: 'outbound', summary: 'Email sent (set on the board)', user_id: owner },
    { channel: 'email', direction: 'outbound', summary: 'Reminder sent (set on the board)', user_id: owner },
    { channel: 'note', direction: 'internal', summary: 'Status set on the board: reminder_sent – Still waiting', user_id: owner },
    // The stage trigger writes its note while the lead is updated, before the board's own note.
    { channel: 'note', direction: 'internal', summary: 'stage: approach → meeting', user_id: owner },
    { channel: 'note', direction: 'internal', summary: 'Status set on the board: meeting', user_id: owner },
  ]);

  // Back from a meeting to a message status corrects the status: no message is recorded.
  await setStatus(company.id, 'email_sent');
  assert.deepEqual((await activities(lead.id)).slice(7).map(({ direction, summary }) => [direction, summary]), [
    ['internal', 'stage: meeting → approach'], ['internal', 'Status set on the board: email_sent'],
  ]);

  // A reminder on a lead with no message yet is an e-mail; one after a call is a call.
  const quiet = await newCompany();
  const quietLead = await newLead(quiet.id);
  await setStatus(quiet.id, 'reminder_sent');
  const called = await newCompany();
  const calledLead = await newLead(called.id);
  await db.query(`insert into activities (company_id, lead_id, channel, direction, summary, occurred_at) values ($1, $2, 'phone', 'outbound', 'Called', now() - interval '1 day')`,
    [called.id, calledLead.id]);
  await setStatus(called.id, 'reminder_sent');
  assert.equal((await activities(quietLead.id))[0].channel, 'email');
  assert.equal((await activities(calledLead.id)).at(-1).channel, 'phone');

  // The lead's last activity moves to now, and the returned row shows it.
  const stale = await newCompany();
  await newLead(stale.id, { last_activity_at: '2026-01-01T00:00:00Z' });
  const touched = await setStatus(stale.id, 'linkedin_sent');
  assert.ok(Date.now() - touched.last_activity_at.getTime() < 60_000);
});

test('R-BOARD-06: a connection request is an outbound entry, an accepted one a note, and a corrected status sends nothing', async () => {
  const company = await newCompany();
  const lead = await newLead(company.id);
  await setStatus(company.id, 'invite_sent');
  await setStatus(company.id, 'invite_accepted');
  await setStatus(company.id, 'linkedin_sent');
  await setStatus(company.id, 'invite_sent');   // it was only a request after all
  assert.deepEqual((await activities(lead.id)).map(({ channel, direction, summary }) => [channel, direction, summary]), [
    ['linkedin', 'outbound', 'LinkedIn connection request sent (set on the board)'],
    ['note', 'internal', 'Status set on the board: invite_accepted'],
    ['linkedin', 'outbound', 'LinkedIn message sent (set on the board)'],
    ['note', 'internal', 'Status set on the board: invite_sent'],
  ]);
  // After an e-mail, a request is a new way to reach them.
  const mailed = await newCompany();
  const mailedLead = await newLead(mailed.id, { approach_step: 'email_sent' });
  await setStatus(mailed.id, 'invite_sent');
  assert.deepEqual((await activities(mailedLead.id)).map((a) => [a.channel, a.direction]), [['linkedin', 'outbound']]);
  // A LinkedIn message marked sent moves the lead on from the request.
  const contact = await one(`insert into contacts (company_id, full_name, email, department) values ($1, 'P', 'p@example.com', 'sales') returning id`, [mailed.id]);
  await db.query(`insert into drafts (company_id, lead_id, contact_id, kind, channel, language, content, status, sent_at, created_by)
    values ($1, $2, $3, 'first_approach', 'linkedin', 'en', 'x', 'sent', now(), $4)`, [mailed.id, mailedLead.id, contact.id, owner]);
  assert.equal((await one('select approach_step from leads where id = $1', [mailedLead.id])).approach_step, 'linkedin_sent');
});

test('R-BOARD-07: nothing happens when the status is already the one asked and no note is given', async () => {
  const company = await newCompany();
  const lead = await newLead(company.id, { approach_step: 'email_sent' });
  const audited = async () => (await one(`select count(*)::int n from audit_log where entity = 'leads' and entity_id = $1`, [String(lead.id)])).n;
  const auditBefore = await audited();
  const same = await setStatus(company.id, 'email_sent');
  assert.equal(same.id, lead.id);
  assert.deepEqual(await activities(lead.id), []);
  assert.equal(await audited(), auditBefore);
  // An empty note is no note; an open lead without a step is "not started".
  await setStatus(company.id, 'email_sent', '   ');
  assert.deepEqual(await activities(lead.id), []);
  const bare = await newCompany();
  const bareLead = await newLead(bare.id);
  await setStatus(bare.id, 'not_started');
  assert.deepEqual(await activities(bareLead.id), []);
  // With a note it is written down.
  await setStatus(company.id, 'email_sent', 'Checked again');
  assert.deepEqual((await activities(lead.id)).map((a) => a.summary), ['Status set on the board: email_sent – Checked again']);
});

test('R-BOARD-08: only a person sets the board status; the status, the company and the note are checked', async () => {
  const company = await newCompany();
  const lead = await newLead(company.id);
  await assert.rejects(setStatus(company.id, 'meeting', null, agent(owner)), /Only a signed-in person/);
  await assert.rejects(setStatus(company.id, 'meeting', null, person(stranger)), /Only a signed-in person/);
  await asRequest(db, null, () => assert.rejects(one('select * from set_tracker_status($1, $2)', [company.id, 'meeting']), DENIED));
  for (const bad of ['won', 'in_review', 'no_lead', 'Meeting', '', null]) {
    await assert.rejects(setStatus(company.id, bad), (e) => e.code === '23514' && /board statuses/.test(e.message), String(bad));
  }
  await assert.rejects(setStatus(9_999_999, 'meeting'), (e) => e.code === 'P0002' && /Company 9999999 was not found/.test(e.message));
  await assert.rejects(setStatus(company.id, 'meeting', 'x'.repeat(1001)), (e) => e.code === '23514' && /1,000/.test(e.message));
  const ok = await setStatus(company.id, 'meeting', `  ${'x'.repeat(1000)}  `);
  assert.equal(ok.stage, 'meeting');
  assert.equal((await one('select stage from leads where id = $1', [lead.id])).stage, 'meeting');
  // Nothing was written by the refused calls.
  assert.equal((await all(`select 1 from activities where lead_id = $1 and summary like 'Status set on the board%'`, [lead.id])).length, 1);

  const fn = await one(`select p.prosecdef, p.proconfig, has_function_privilege('anon', p.oid, 'execute') as anon,
      has_function_privilege('authenticated', p.oid, 'execute') as auth
    from pg_proc p where p.oid = 'public.set_tracker_status(bigint, text, text)'::regprocedure`);
  assert.deepEqual([fn.prosecdef, fn.anon, fn.auth], [false, false, true]);
  assert.ok(fn.proconfig.includes('search_path=""'));
});

test('R-BOARD-01: the three tracker columns of a company: allowed values, and a person edits them directly', async () => {
  const company = await newCompany();
  assert.deepEqual([company.reapproach, company.original_disqualification, company.search_template_codes], [null, null, []]);
  await asOwner(async () => {
    for (const value of REAPPROACH) {
      const row = await one('update companies set reapproach = $2 where id = $1 returning reapproach', [company.id, value]);
      assert.equal(row.reapproach, value);
    }
    const row = await one(`update companies set original_disqualification = $2, search_template_codes = $3 where id = $1 returning *`,
      [company.id, 'Too small in 2024', ['SH1', 'SH3']]);
    assert.deepEqual([row.original_disqualification, row.search_template_codes], ['Too small in 2024', ['SH1', 'SH3']]);
    await one(`update companies set reapproach = null, original_disqualification = $2, search_template_codes = '{}' where id = $1 returning id`,
      [company.id, 'x'.repeat(500)]);
  });
  const refused = [
    ['reapproach', 'maybe'], ['original_disqualification', 'x'.repeat(501)],
    ['search_template_codes', ['sh1']], ['search_template_codes', ['SH 1']], ['search_template_codes', ['S']],
    ['search_template_codes', ['SH1', null]], ['search_template_codes', ['']], ['search_template_codes', ['SH1,SH2']],
    ['search_template_codes', Array.from({ length: 21 }, (_, i) => `C${i + 10}`)],
  ];
  for (const [column, value] of refused) {
    await assert.rejects(db.query(`update companies set ${column} = $2 where id = $1`, [company.id, value]), (e) => e.code === '23514', `${column} ${value}`);
  }
  await assert.rejects(db.query(`update companies set search_template_codes = null where id = $1`, [company.id]), (e) => e.code === '23502');
  // The edits are audited.
  const audit = await all(`select detail from audit_log where entity = 'companies' and entity_id = $1 and action = 'update'`, [String(company.id)]);
  assert.ok(audit.some((a) => /original_disqualification/.test(a.detail) && /search_template_codes/.test(a.detail)));
});

test('R-BOARD-01: an agent edits neither the tracker columns nor the approach step', async () => {
  const company = await newCompany();
  const lead = await newLead(company.id);
  await asAgent(async () => {
    const co = await db.query(`update companies set reapproach = 'approach', search_template_codes = '{SH1}' where id = $1`, [company.id]);
    assert.equal(co.affectedRows, 0);
    const ld = await db.query(`update leads set approach_step = 'email_sent' where id = $1`, [lead.id]);
    assert.equal(ld.affectedRows, 0);
    await assert.rejects(db.query(`insert into leads (company_id, origin, status, target_country, need_type, business_need, approach_step)
      values ($1, 'manual', 'needs_review', 'India', 'other', 'Agent lead', 'email_sent')`, [company.id]), /row-level security/);
    // It still reads them.
    assert.equal((await one('select approach_step from leads where id = $1', [lead.id])).approach_step, null);
  });
  assert.deepEqual(
    [(await one('select reapproach, search_template_codes from companies where id = $1', [company.id])).reapproach,
      (await one('select approach_step from leads where id = $1', [lead.id])).approach_step], [null, null]);
});

test('R-BOARD-01: a lead\'s approach step is one of four, or empty; a person may set it directly', async () => {
  const company = await newCompany();
  const lead = await newLead(company.id);
  await asOwner(async () => {
    for (const step of APPROACH_STEPS) {
      assert.equal((await one('update leads set approach_step = $2 where id = $1 returning approach_step', [lead.id, step])).approach_step, step);
    }
  });
  await assert.rejects(db.query(`update leads set approach_step = 'meeting' where id = $1`, [lead.id]), (e) => e.code === '23514');
});
