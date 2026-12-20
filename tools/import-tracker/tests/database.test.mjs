// The generated SQL on a real (in-process) Postgres with every migration and a synthetic snapshot loaded: what the
// rows look like afterwards, that the triggers and constraints accept them, and that a second run changes nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildImport } from '../src/buildImport.ts';
import { changedTables, checkImport, databaseFromSnapshot, dumpTables, run } from '../src/rehearse.ts';
import { IMPORTED_AT, OMER, SHIR, parseRows, snapshot } from './fixtures.mjs';

const ROWS = [
  // New companies, one per status.
  { name: "O'Brien \"Tools\" בע\"מ", status: 'Not started', website: 'obrien.test', segment: 'Components & Electronics',
    description: 'כלים\nושורה שנייה', notes: "Line one\nLine 'two' \\ end", otherContacts: 'Ruth / CFO', addedOn: '2026-11-08',
    source: 'בנק מקורי', mandate: 'SH1 + SH3', reapproach: 'לבדוק', originalDisqualification: 'אין מענה' },
  { name: 'New LinkedIn', status: 'LinkedIn sent', lastTouch: '2026-12-01', touches: 1, contactName: 'Avi Ron',
    email: 'Avi@NewLinkedIn.test', linkedin: 'linkedin.com/in/avi-ron', jobTitle: 'CEO', owner: 'עומר' },
  { name: 'New Email', status: 'Email sent', lastTouch: '2026-12-02', touches: 2, contactName: 'Noa Bar', email: 'noa@', linkedin: 'לא ענה',
    segment: 'לסיווג — to classify', website: 'אין' },
  { name: 'New Reminder', status: 'Reminder sent', lastTouch: '2026-12-03', contactName: 'Eli Gat', linkedin: 'https://il.linkedin.com/in/eli' },
  { name: 'New Meeting', status: 'Call / meeting', response: 'חיובי', lastTouch: '2026-12-04', nextStep: 'שיחה ראשונה', nextStepDate: '2026-12-22' },
  { name: 'New Proposal', status: 'Proposal', owner: '—', nextStep: 'לשלוח הצעה' },
  { name: 'New Not Interested', status: 'Not interested', lastTouch: '2026-10-07', closeReason: 'לא מעוניינים כרגע', addedOn: '2026-10-01' },
  { name: 'New No Answer', status: 'Closed — no response', addedOn: '2026-10-11' },
  { name: 'New Not Relevant', status: 'Not relevant', mandate: 'SH3' },
  // Matched companies.
  { name: 'Alpha Systems', status: 'Not interested', contactName: 'dana levi', jobTitle: 'VP Sales', email: 'dana@alpha.test',
    lastTouch: '2026-11-20', touches: 3, notes: 'Sheet note', owner: 'עומר' },
  { name: 'Beta Foods', status: 'Email sent', notes: 'Sheet text', segment: 'Food', response: 'חיובי', lastTouch: '2026-11-25' },
  { name: 'Gamma', status: 'Not relevant', closeReason: 'Wrong market' },
  { name: 'Delta Metals', status: 'Call / meeting', lastTouch: '2026-11-10', nextStep: 'Call again' },
  { name: 'Epsilon', status: 'Proposal', notes: 'Same text', website: 'https://epsilon.test/new' },
];

let db;
let result;
let start;
let first;
let second;

before(async () => {
  result = buildImport({ rows: parseRows(ROWS), snapshot: snapshot(), importedAt: IMPORTED_AT, sourceName: 'tracker.xlsx' });
  db = await databaseFromSnapshot(snapshot());
  start = await dumpTables(db);
  await run(db, result.sql);
  first = await dumpTables(db);
  result.failures = checkImport(result, start, first);
  await run(db, result.sql);
  second = await dumpTables(db);
});
after(async () => { await db?.close(); });

const company = (name) => first.companies.find((c) => c.name === name);
const leadsOf = (name) => first.leads.filter((l) => l.company_id === company(name).id);
const one = (rows, what) => { assert.equal(rows.length, 1, what); return rows[0]; };
const leadOf = (name) => one(leadsOf(name), `${name} has one lead`);

test('every promise of the rehearsal holds (board status, owners, mandates, reapproach, nothing else changed)', () => {
  assert.deepEqual(result.failures, []);
  assert.equal(result.totals.newCompanies, 9);
  assert.equal(result.totals.matchedCompanies, 5);
});

test('running the SQL a second time changes nothing and adds nothing', () => {
  assert.deepEqual(changedTables(first, second), []);
});

test('each status on a new company gives the lead trackerFields describes', () => {
  const shape = (name) => { const l = leadOf(name); return [l.status, l.stage, l.approach_step, l.close_reason]; };
  assert.deepEqual(shape("O'Brien \"Tools\" בע\"מ"), ['open', 'approach', 'not_started', null]);
  assert.deepEqual(shape('New LinkedIn'), ['open', 'approach', 'linkedin_sent', null]);
  assert.deepEqual(shape('New Email'), ['open', 'approach', 'email_sent', null]);
  assert.deepEqual(shape('New Reminder'), ['open', 'approach', 'reminder_sent', null]);
  assert.deepEqual(shape('New Meeting'), ['open', 'meeting', null, null]);
  assert.deepEqual(shape('New Proposal'), ['open', 'quote', null, null]);
  assert.deepEqual(shape('New Not Interested'), ['lost', 'approach', null, 'not_interested']);
  assert.deepEqual(shape('New No Answer'), ['lost', 'approach', null, 'no_answer']);
  assert.deepEqual(shape('New Not Relevant'), ['lost', 'approach', null, 'not_relevant']);
});

test('a new company: values, Hebrew, quotes and newlines arrive exactly; dates are 12:00 UTC of the sheet day', () => {
  const c = company("O'Brien \"Tools\" בע\"מ");
  assert.equal(c.website, 'https://obrien.test');
  assert.equal(c.industry, 'Components & Electronics');
  assert.equal(c.country, 'Israel');
  assert.equal(c.origin, 'manual');
  assert.equal(c.description, 'כלים\nושורה שנייה');
  assert.equal(c.notes, "Line one\nLine 'two' \\ end\n\nאנשי קשר נוספים: Ruth / CFO");
  assert.deepEqual(c.search_template_codes, ['SH1', 'SH3']);
  assert.equal(c.reapproach, 'check_first');
  assert.equal(c.original_disqualification, 'אין מענה');
  assert.equal(c.outreach_owner_id, SHIR);
  assert.equal(new Date(c.created_at).toISOString(), '2026-11-08T12:00:00.000Z');
  const l = leadOf("O'Brien \"Tools\" בע\"מ");
  assert.equal(l.origin, 'manual');
  assert.equal(l.originator, 'partner:SHEPHA');
  assert.equal(l.search_template_id, 1);
  assert.equal(l.deal_model, 'commission', 'the SH1 template default');
  assert.equal(l.relationship_role, 'client');
  assert.equal(l.need_type, 'market_entry_distribution');
  assert.equal(l.business_need, 'כניסה לשוק ההודי עם SHEPHA');
  assert.equal(l.target_country, 'India');
  for (const column of ['created_at', 'decided_at', 'stage_changed_at']) assert.equal(new Date(l[column]).toISOString(), '2026-11-08T12:00:00.000Z', column);
  assert.equal(l.decided_by, SHIR);
  assert.equal(l.owner_id, SHIR);

  const placeholder = company('New Email');
  assert.equal(placeholder.industry, 'unknown');
  assert.equal(placeholder.website, null);
  assert.equal(company('New LinkedIn').outreach_owner_id, OMER);
  assert.equal(company('New Proposal').outreach_owner_id, null);
});

test('an SH3-only lead is a one-off supplier connection; the rest use the SH1 wording; originator by source', () => {
  const l = leadOf('New Not Relevant');
  assert.equal(l.relationship_role, 'supplier');
  assert.equal(l.need_type, 'sourcing');
  assert.equal(l.business_need, 'חיבור חד-פעמי לספק או יצרן');
  assert.equal(l.search_template_id, 2);
  assert.equal(l.deal_model, 'retainer', 'SH3 has no default');
  assert.equal(l.originator, 'staff:shir');
});

test('a new closed lead: closed at the last touch, else the added date, else the import time; close note from the sheet', () => {
  const ni = leadOf('New Not Interested');
  assert.equal(new Date(ni.closed_at).toISOString(), '2026-10-07T12:00:00.000Z');
  assert.equal(ni.close_note, 'לא מעוניינים כרגע');
  assert.equal(new Date(ni.last_activity_at).toISOString(), '2026-10-07T12:00:00.000Z', 'the last touch, not the import day');
  assert.equal(new Date(leadOf('New No Answer').closed_at).toISOString(), '2026-10-11T12:00:00.000Z');
  assert.equal(new Date(leadOf('New Not Relevant').closed_at).toISOString(), IMPORTED_AT);
  assert.equal(leadOf('New Meeting').closed_at, null);
});

test('a positive reply sets replied_at to the last touch when the lead has none', () => {
  assert.equal(new Date(leadOf('New Meeting').replied_at).toISOString(), '2026-12-04T12:00:00.000Z');
  assert.equal(new Date(leadOf('Beta Foods').replied_at).toISOString(), '2026-11-25T12:00:00.000Z');
  assert.equal(leadOf('New Proposal').replied_at, null);
});

test('matched companies: industry from a real segment, website only when empty, notes merged with nothing lost', () => {
  const alpha = company('Alpha Systems Ltd');
  assert.equal(alpha.notes, 'Sheet note');
  assert.equal(alpha.outreach_owner_id, OMER);
  assert.equal(alpha.website, 'https://www.alpha.test', 'kept');
  const beta = company('Beta Foods');
  assert.equal(beta.notes, 'Sheet text\n\n— לפני הייבוא מהגיליון —\nOld CRM note');
  assert.equal(beta.industry, 'Food');
  const epsilon = company('Epsilon');
  assert.equal(epsilon.notes, 'Same text');
  assert.equal(epsilon.website, 'https://epsilon.test');
  assert.equal(company('Gamma').industry, 'unknown', 'no segment in the sheet: kept');
  const outside = second.companies.find((c) => c.name === 'Outside Co');
  assert.equal(outside.notes, 'untouched');
  assert.equal(outside.reapproach, null);
});

test('a needs_review lead becomes open, accepted by its owner at the import time', () => {
  const l = leadOf('Beta Foods');
  assert.deepEqual([l.status, l.stage, l.approach_step], ['open', 'approach', 'email_sent']);
  assert.equal(new Date(l.decided_at).toISOString(), IMPORTED_AT);
  assert.equal(l.decided_by, SHIR);
  assert.equal(l.deal_model, 'commission', 'from its template SH1');
  assert.equal(l.origin, 'research', 'its evidence stays');
});

test('a rejected lead becomes lost without taking the import moment as its dates', () => {
  const l = leadOf('Gamma');
  assert.deepEqual([l.status, l.stage, l.close_reason, l.close_note, l.decision_reason], ['lost', 'approach', 'not_relevant', 'Wrong market', null]);
  assert.equal(new Date(l.closed_at).toISOString(), IMPORTED_AT, 'no touch or added date in the sheet');
  assert.equal(new Date(l.stage_changed_at).toISOString(), IMPORTED_AT);
  assert.ok(new Date(l.last_activity_at).getTime() <= new Date(IMPORTED_AT).getTime());
});

test('an open lead closed by the sheet, and a lost lead reopened at a meeting', () => {
  const alpha = leadOf('Alpha Systems Ltd');
  assert.deepEqual([alpha.status, alpha.close_reason], ['lost', 'not_interested']);
  assert.equal(new Date(alpha.closed_at).toISOString(), '2026-11-20T12:00:00.000Z');
  assert.equal(alpha.owner_id, OMER);
  const delta = leadOf('Delta Metals');
  assert.deepEqual([delta.status, delta.stage, delta.closed_at, delta.close_reason], ['open', 'meeting', null, null]);
  const stageNote = first.activities.filter((a) => a.lead_id === delta.id && a.summary === 'stage: approach → meeting');
  assert.equal(stageNote.length, 1, 'the stage trigger writes its timeline note once');
});

test('contacts: added confirmed, an existing one filled only where empty, a malformed address left out', () => {
  const avi = one(first.contacts.filter((c) => c.full_name === 'Avi Ron'), 'Avi once');
  assert.deepEqual([avi.status, avi.department, avi.email, avi.linkedin_url, avi.job_title, avi.preferred_channel],
    ['confirmed', 'other', 'avi@newlinkedin.test', 'https://linkedin.com/in/avi-ron', 'CEO', 'email']);
  const noa = one(first.contacts.filter((c) => c.full_name === 'Noa Bar'), 'Noa once');
  assert.deepEqual([noa.email, noa.linkedin_url, noa.preferred_channel], [null, null, null]);
  assert.ok(result.warnings.some((w) => w.includes('"noa@" is not an address')));
  const dana = one(first.contacts.filter((c) => c.company_id === 1), 'Alpha keeps one contact');
  assert.deepEqual([dana.full_name, dana.job_title, dana.email, dana.department], ['Dana Levi', 'VP Sales', 'dana@alpha.test', 'sales']);
});

test('last touch: one outbound activity on the lead, on the sheet day, by the owner; none when that day has one', () => {
  const touch = (name) => first.activities.filter((a) => a.company_id === company(name).id && a.summary.includes('יובא מהגיליון'));
  const linkedin = one(touch('New LinkedIn'), 'one touch');
  assert.deepEqual([linkedin.channel, linkedin.direction, linkedin.user_id, linkedin.lead_id],
    ['linkedin', 'outbound', OMER, leadOf('New LinkedIn').id]);
  assert.equal(new Date(linkedin.occurred_at).toISOString(), '2026-12-01T12:00:00.000Z');
  assert.equal(linkedin.summary, 'נגיעה אחרונה לפי הגיליון (1 נגיעות בסך הכול) · יובא מהגיליון');
  assert.equal(linkedin.contact_id, first.contacts.find((c) => c.full_name === 'Avi Ron').id);
  assert.equal(one(touch('New Email'), 'one').channel, 'email', 'malformed e-mail, no LinkedIn: email');
  assert.equal(one(touch('New Reminder'), 'one').channel, 'linkedin');
  assert.equal(one(touch('Alpha Systems Ltd'), 'one').channel, 'email');
  assert.equal(touch('Delta Metals').length, 0, 'Delta already has an outbound activity that day');
  // The activity moves a lead's last activity forward only: a lead made at the import time keeps that later time.
  assert.equal(new Date(leadOf('New LinkedIn').last_activity_at).toISOString(), IMPORTED_AT);
  assert.equal(new Date(leadOf('Alpha Systems Ltd').last_activity_at).toISOString(), '2026-11-20T12:00:00.000Z');
});

test('next step: an open task with the due date, for the owner, else Shir; no copy of an open task', () => {
  const task = one(first.tasks.filter((t) => t.company_id === company('New Meeting').id), 'one task');
  assert.deepEqual([task.description, task.due_date, task.assignee_id, task.done, task.is_client_commitment, task.lead_id],
    ['שיחה ראשונה', '2026-12-22', SHIR, false, false, leadOf('New Meeting').id]);
  assert.equal(one(first.tasks.filter((t) => t.company_id === company('New Proposal').id), 'one').assignee_id, SHIR, 'no owner: Shir');
  assert.equal(first.tasks.filter((t) => t.company_id === 4).length, 1, 'Delta keeps its one "Call again"');
});

test('the import is audited as changes by nobody, not by an agent', () => {
  assert.ok(first.audit_log.length > 0);
  assert.ok(first.audit_log.every((entry) => entry.actor_id === null && entry.via_agent === false));
  assert.equal(second.audit_log.length, first.audit_log.length);
});

test('the rehearsal checks are not empty: a wrong expectation or a stray change is reported', () => {
  const wrong = { ...result, plans: result.plans.map((p) => (p.row.name === 'Gamma' ? { ...p, status: 'meeting', reapproach: 'do_not_approach' } : p)) };
  const failures = checkImport(wrong, start, first);
  assert.ok(failures.some((f) => f.includes('Gamma') && f.includes('the board shows not_relevant, the sheet says meeting')));
  assert.ok(failures.some((f) => f.includes('Gamma') && f.includes('reapproach')));
  const tampered = { ...first, companies: first.companies.map((c) => (c.name === 'Outside Co' ? { ...c, notes: 'changed' } : c)) };
  assert.ok(checkImport(result, start, tampered).some((f) => f.includes('Outside Co') && f.includes('not in the sheet but changed')));
  assert.deepEqual(changedTables(first, tampered), ['companies']);
});
