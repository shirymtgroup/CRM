// Meeting gates (migration 20261209000012; docs/rule-inventory.md R-MEET-01..07): scheduling from a lead or a company
// with its attendees, changing and cancelling. Completing is complete_meeting (crm.test.mjs).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';

let db;
let owner;
let colleague;
let company;
let otherCompany;
let n = 0;

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const asOwner = (work) => asRequest(db, person(owner), work);
const asAgent = (work) => asRequest(db, agent(owner), work);
const signedOut = (work) => asRequest(db, null, work);
const SOON = '2027-01-10T09:00:00Z';

/** Refused with this errcode and a message matching `message`. */
async function refused(promise, code, message) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.code, code, `${error.message} (${error.code})`);
    if (message) assert.match(error.message, message);
    return true;
  });
}

async function newContact(companyId, fields = {}) {
  n += 1;
  return one(`insert into contacts (company_id, full_name, department, status) values ($1, $2, 'sales', $3) returning *`,
    [companyId, fields.full_name ?? `Person ${n}`, fields.status ?? 'confirmed']);
}
async function newLead(fields = {}) {
  return one(`insert into leads (company_id, origin, target_country, need_type, business_need, status, stage, owner_id)
    values ($1, 'manual', 'India', 'other', 'Deal', $2, $3, $4) returning *`,
  [fields.company ?? company, fields.status ?? 'open', fields.stage === undefined ? 'approach' : fields.stage, owner]);
}

/** schedule_meeting with named arguments. */
function schedule(args) {
  const names = Object.keys(args);
  return one(`select * from public.schedule_meeting(${names.map((name, i) => `${name} => $${i + 1}`).join(', ')})`, Object.values(args));
}
function change(id, args) {
  const names = Object.keys(args);
  return one(`select * from public.change_meeting(p_meeting_id => $1${names.map((name, i) => `, ${name} => $${i + 2}`).join('')})`,
    [id, ...Object.values(args)]);
}

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  colleague = await addMember(db, 'colleague@example.com', 'Colleague');
  company = (await one(`insert into companies (name, industry) values ('Acme', 'Food') returning id`)).id;
  otherCompany = (await one(`insert into companies (name, industry) values ('Other', 'Tech') returning id`)).id;
});

test('R-MEET-01/02/04: a meeting from an open lead gets its company, people, organiser and names; the lead moves to stage meeting', async () => {
  const lead = await newLead();
  const dana = await newContact(company, { full_name: 'Dana Levi' });
  const itai = await newContact(company, { full_name: 'Itai Golan' });
  const meeting = await asOwner(() => schedule({
    p_title: ' Intro call ', p_scheduled_at: SOON, p_lead_id: lead.id, p_duration_minutes: 45, p_location: ' https://meet.example/x ',
    p_contact_ids: [dana.id, itai.id, dana.id], p_person_ids: [owner, colleague],
  }));
  assert.equal(meeting.title, 'Intro call');
  assert.equal(meeting.location, 'https://meet.example/x');
  assert.equal(meeting.company_id, company);
  assert.equal(meeting.lead_id, lead.id);
  assert.equal(meeting.contact_id, dana.id);
  assert.equal(meeting.duration_minutes, 45);
  assert.equal(meeting.status, 'scheduled');
  assert.equal(meeting.organizer_id, owner);
  assert.deepEqual(meeting.attendee_contact_ids.map(Number), [dana.id, itai.id].map(Number));
  assert.deepEqual(meeting.attendee_person_ids, [owner, colleague]);
  assert.equal(meeting.attendees, 'Dana Levi, Itai Golan, Owner, Colleague');

  const after = await one(`select stage from leads where id = $1`, [lead.id]);
  assert.equal(after.stage, 'meeting');
  const note = await one(`select summary from activities where lead_id = $1 and channel = 'note' order by id desc limit 1`, [lead.id]);
  assert.equal(note.summary, 'stage: approach → meeting');
  const audit = await one(`select action, actor_id from audit_log where entity = 'meetings' and entity_id = $1`, [String(meeting.id)]);
  assert.deepEqual(audit, { action: 'insert', actor_id: owner });
});

test('a lead past stage meeting keeps its stage; the default length is 60 minutes', async () => {
  const lead = await newLead({ stage: 'quote' });
  const meeting = await asOwner(() => schedule({ p_title: 'Pricing', p_scheduled_at: SOON, p_lead_id: lead.id }));
  assert.equal(meeting.duration_minutes, 60);
  assert.equal(meeting.contact_id, null);
  assert.equal(meeting.attendees, null);
  assert.equal((await one(`select stage from leads where id = $1`, [lead.id])).stage, 'quote');
});

test('R-MEET-01/02: the title, time, length, place, company and lead are checked', async () => {
  const lead = await newLead();
  await asOwner(async () => {
    await refused(schedule({ p_title: '  ', p_scheduled_at: SOON, p_company_id: company }), '23514', /needs a title/);
    await refused(schedule({ p_title: 'x'.repeat(201), p_scheduled_at: SOON, p_company_id: company }), '23514', /at most 200/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: null, p_company_id: company }), '23514', /date and time/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company, p_duration_minutes: 4 }), '23514', /5 to 720/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company, p_duration_minutes: 721 }), '23514', /5 to 720/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company, p_location: 'x'.repeat(201) }), '23514', /place or link/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON }), '23514', /needs a company or a person/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: 999999 }), 'P0002', /Company 999999 was not found/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_lead_id: 999999 }), 'P0002', /Lead 999999 was not found/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_lead_id: lead.id, p_company_id: otherCompany }), '23514', /another company/);
  });
  const closed = await newLead({ status: 'won', stage: 'quote' });
  await asOwner(() => refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_lead_id: closed.id }), '23514', /from an open lead/));
});

test('R-MEET-04: people are confirmed and of the company; a person without one joins it; without a company the person\'s is taken', async () => {
  const theirs = await newContact(otherCompany, { full_name: 'Elsewhere' });
  const suggested = await newContact(company, { status: 'suggested' });
  const loose = await newContact(null, { full_name: 'No Company' });
  await asOwner(async () => {
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company, p_contact_ids: [theirs.id] }), '23514', /Elsewhere belongs to another company/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company, p_contact_ids: [suggested.id] }), '23514', /not a confirmed contact/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company, p_contact_ids: [999999] }), 'P0002', /Contact 999999/);
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company, p_person_ids: ['00000000-0000-0000-0000-000000000001'] }), '23514', /listed person/);

    const met = await schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company, p_contact_ids: [loose.id] });
    assert.equal(met.company_id, company);
    assert.equal((await one(`select company_id from contacts where id = $1`, [loose.id])).company_id, company);

    const byPerson = await schedule({ p_title: 'M', p_scheduled_at: SOON, p_contact_ids: [theirs.id] });
    assert.equal(byPerson.company_id, otherCompany);
    assert.equal(byPerson.lead_id, null);
  });
  // A person without any company: a meeting with the person only.
  const nobody = await newContact(null, { full_name: 'Free Agent' });
  const alone = await asOwner(() => schedule({ p_title: 'Coffee', p_scheduled_at: SOON, p_contact_ids: [nobody.id] }));
  assert.equal(alone.company_id, null);
  assert.equal(alone.contact_id, nobody.id);
});

test('R-MEET-07: a scheduled meeting can be renamed, moved, given another place and other attendees', async () => {
  const dana = await newContact(company, { full_name: 'Dana' });
  const noa = await newContact(company, { full_name: 'Noa' });
  const meeting = await asOwner(() => schedule({ p_title: 'Intro', p_scheduled_at: SOON, p_company_id: company, p_location: 'Office',
    p_contact_ids: [dana.id], p_person_ids: [owner] }));
  await asOwner(async () => {
    const moved = await change(meeting.id, { p_scheduled_at: '2027-01-12T14:30:00Z', p_duration_minutes: 90 });
    assert.equal(new Date(moved.scheduled_at).toISOString(), '2027-01-12T14:30:00.000Z');
    assert.equal(moved.duration_minutes, 90);
    assert.equal(moved.title, 'Intro');
    assert.equal(moved.location, 'Office');
    assert.equal(moved.attendees, 'Dana, Owner');

    const renamed = await change(meeting.id, { p_title: 'Second call', p_location: '', p_contact_ids: [noa.id], p_person_ids: [colleague] });
    assert.equal(renamed.title, 'Second call');
    assert.equal(renamed.location, null);
    assert.equal(renamed.contact_id, noa.id);
    assert.equal(renamed.attendees, 'Noa, Colleague');

    await refused(change(meeting.id, { p_title: ' ' }), '23514', /needs a title/);
    await refused(change(meeting.id, { p_duration_minutes: 1000 }), '23514', /5 to 720/);
    const theirs = await newContact(otherCompany);
    await refused(change(meeting.id, { p_contact_ids: [theirs.id] }), '23514', /another company/);
    await refused(change(999999, { p_title: 'X' }), 'P0002', /was not found/);
  });
  const audit = await one(`select count(*)::int as n from audit_log where entity = 'meetings' and entity_id = $1 and action = 'update'`, [String(meeting.id)]);
  assert.equal(audit.n, 2);
});

test('R-MEET-07: cancelling keeps the reason; a cancelled or summarised meeting cannot be changed or cancelled again', async () => {
  const meeting = await asOwner(() => schedule({ p_title: 'Intro', p_scheduled_at: SOON, p_company_id: company }));
  await asOwner(async () => {
    await refused(one(`select * from public.cancel_meeting($1, $2)`, [meeting.id, 'x'.repeat(1001)]), '23514', /at most 1,000/);
    const cancelled = await one(`select * from public.cancel_meeting($1, $2)`, [meeting.id, ' They asked to postpone ']);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.cancel_reason, 'They asked to postpone');
    await refused(one(`select * from public.cancel_meeting($1)`, [meeting.id]), '23514', /Only a scheduled meeting can be cancelled/);
    await refused(change(meeting.id, { p_title: 'Again' }), '23514', /Only a scheduled meeting can be changed/);
    await refused(one(`select * from public.complete_meeting($1, 'ok')`, [meeting.id]), '23514', /Only a scheduled meeting/);
    await refused(one(`select * from public.cancel_meeting(999999)`), 'P0002', /was not found/);

    const done = await schedule({ p_title: 'Done one', p_scheduled_at: '2026-01-01T09:00:00Z', p_company_id: company });
    await one(`select * from public.complete_meeting($1, 'Went well')`, [done.id]);
    await refused(change(done.id, { p_title: 'Again' }), '23514', /Only a scheduled meeting can be changed/);
    await refused(one(`select * from public.cancel_meeting($1)`, [done.id]), '23514', /Only a scheduled meeting/);
  });
  const audit = await one(`select detail from audit_log where entity = 'meetings' and entity_id = $1 and action = 'update'`, [String(meeting.id)]);
  assert.match(audit.detail, /status: scheduled -> cancelled/);
});

test('an agent and a signed-out visitor may not schedule, change or cancel a meeting', async () => {
  const meeting = await asOwner(() => schedule({ p_title: 'Intro', p_scheduled_at: SOON, p_company_id: company }));
  await asAgent(async () => {
    await refused(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company }), '42501');
    await refused(change(meeting.id, { p_title: 'X' }), '42501');
    await refused(one(`select * from public.cancel_meeting($1)`, [meeting.id]), '42501');
  });
  await signedOut(async () => {
    await assert.rejects(schedule({ p_title: 'M', p_scheduled_at: SOON, p_company_id: company }), /permission denied/);
    await assert.rejects(one(`select * from public.cancel_meeting($1)`, [meeting.id]), /permission denied/);
  });
  assert.equal((await one(`select status from meetings where id = $1`, [meeting.id])).status, 'scheduled');
});
