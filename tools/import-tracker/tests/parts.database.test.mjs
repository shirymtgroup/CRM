// The funds and excluded parts on a real (in-process) Postgres with every migration and a synthetic snapshot: they
// apply cleanly, the board status the database computes is the expected one, and a second run changes nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildExcluded } from '../src/buildExcluded.ts';
import { buildFunds } from '../src/buildFunds.ts';
import { changedTables, databaseFromSnapshot, dumpTables, run } from '../src/rehearse.ts';
import { boardStatuses, checkPart } from '../src/rehearsePart.ts';
import { OMER, SHIR } from './fixtures.mjs';
import { IMPORTED_AT, parseFunds, partsSnapshot } from './partsFixtures.mjs';

const FUND_ROWS = [
  { name: "Noa O'Hara", firm: 'Oak Ventures', status: 'LinkedIn sent', notes: 'נשלח 15.12, שוב 18/12', linkedin: 'linkedin.com/in/noa-ohara',
    role: 'General Partner. Seed and A', tier: 'A', owner: 'עומר' },
  { name: 'Gil Ram', firm: 'Oak Ventures', status: 'אל תפנו — אותה קרן', notes: 'נועה מטפלת' },
  { name: 'Dan Bar', firm: 'Pine Capital', status: 'Not relevant', notes: 'Only real estate' },
  { name: 'Ella Tov', firm: 'Pine Capital', status: 'Not interested', notes: 'Not now' },
  { name: 'Uri Paz', firm: 'Elm Partners', status: 'Not started', owner: 'שיר' },
  { name: 'Roni Hai', firm: 'Elm Partners', status: 'Call / meeting', owner: 'עומר', notes: 'met 10.12' },
  { name: 'Tal Oren', firm: 'Cedar Ventures', status: 'Not interested', email: 'Other@Cedar.test', role: 'CFO. Ex-bank' },
  { name: 'Lior Shem', firm: 'Birch Capital', status: 'Reminder sent', beforeContacting: 'JOINT: Tomer opens first', notes: '1.12 reminder' },
  { name: 'Yael Dor', firm: 'Spruce Fund', status: 'Email sent', owner: 'דנה כהן', notes: 'sent 3/12/2026', email: 'yael@spruce.test' },
  { name: 'Ori Gal', firm: 'Willow Tech', status: 'Not started', type: 'Family office' },
];

let funds;
let excluded;
const state = {};
let db;

before(async () => {
  const snap = partsSnapshot();
  funds = buildFunds({ rows: parseFunds(FUND_ROWS), snapshot: snap, importedAt: IMPORTED_AT, sourceName: 'tracker.xlsx' });
  excluded = buildExcluded({ snapshot: snap, importedAt: IMPORTED_AT });

  // Each part on its own database from the snapshot, twice.
  for (const [name, result] of [['funds', funds], ['excluded', excluded]]) {
    const database = await databaseFromSnapshot(partsSnapshot());
    const start = await dumpTables(database);
    await run(database, result.sql);
    const first = await dumpTables(database);
    const boards = await boardStatuses(database);
    const checked = checkPart(result, start, first, boards);
    await run(database, result.sql);
    const second = await dumpTables(database);
    state[name] = { start, first, second, boards, ...checked };
    await database.close();
  }
  // Both, in the order the usage text gives: funds, then excluded (built from the same, older snapshot).
  db = await databaseFromSnapshot(partsSnapshot());
  await run(db, funds.sql);
  state.both = { afterFunds: await dumpTables(db) };
  await run(db, excluded.sql);
  state.both.afterBoth = await dumpTables(db);
});
after(async () => { await db?.close(); });

const company = (dump, name) => { const found = dump.companies.filter((c) => c.name === name); assert.equal(found.length, 1, name); return found[0]; };
const leadsOf = (dump, name) => dump.leads.filter((l) => l.company_id === company(dump, name).id);
const contactsOf = (dump, name) => dump.contacts.filter((c) => c.company_id === company(dump, name).id);
const one = (rows, what) => { assert.equal(rows.length, 1, what); return rows[0]; };

test('funds: every check of the rehearsal holds and a second run changes nothing', () => {
  assert.deepEqual(state.funds.failures, []);
  assert.deepEqual(changedTables(state.funds.first, state.funds.second), []);
  assert.deepEqual([funds.totals.newCompanies, funds.totals.matchedCompanies, funds.totals.leadsCreated, funds.totals.leadsKept], [5, 2, 6, 1]);
});

test('funds: the board status computed in SQL is the firm\'s status', () => {
  const { first, boards } = state.funds;
  const board = (name) => boards.get(company(first, name).id);
  assert.deepEqual(['Oak Ventures', 'Pine Capital', 'Elm Partners', 'Cedar Ventures', 'Birch Capital', 'Spruce Fund', 'Willow Tech'].map(board),
    ['linkedin_sent', 'not_interested', 'meeting', 'email_sent', 'reminder_sent', 'email_sent', 'not_started']);
});

test('funds: a new company and its lead', () => {
  const { first } = state.funds;
  const oak = company(first, 'Oak Ventures');
  assert.deepEqual([oak.industry, oak.country, oak.origin, oak.website, oak.description, oak.reapproach, oak.outreach_owner_id],
    ['VC', 'Israel', 'manual', null, null, 'approach', OMER]);
  assert.equal(oak.notes, [
    'Tier A/B · VC', 'YMT angle: Portfolio growth', 'Before contacting: Free to approach (mention Tomer)',
    "Noa O'Hara: General Partner. Seed and A · connected with Tomer since 3 Mar 2015 · נשלח 15.12, שוב 18/12",
    'Gil Ram: Partner. Leads seed rounds · connected with Tomer since 3 Mar 2015 · נועה מטפלת',
  ].join('\n'));
  const lead = one(leadsOf(first, 'Oak Ventures'), 'one lead');
  assert.deepEqual([lead.origin, lead.status, lead.stage, lead.approach_step, lead.owner_id, lead.search_template_id, lead.relationship_role,
    lead.target_country, lead.need_type, lead.business_need, lead.deal_model, lead.originator, lead.decided_by],
  ['manual', 'open', 'approach', 'linkedin_sent', OMER, null, 'unknown', 'Israel', 'other', 'קרן השקעות: הפניות לחברות פורטפוליו', 'retainer', 'staff:shir', OMER]);
  for (const column of ['created_at', 'decided_at', 'stage_changed_at', 'last_activity_at']) assert.equal(new Date(lead[column]).toISOString(), IMPORTED_AT, column);
  assert.equal(company(first, 'Willow Tech').industry, 'Family office');
});

test('funds: a closed firm, the "אל תפנו" contact, the meeting owner, an owner without a profile', () => {
  const { first } = state.funds;
  const pine = one(leadsOf(first, 'Pine Capital'), 'one');
  assert.deepEqual([pine.status, pine.close_reason, pine.close_note], ['lost', 'not_interested', 'Only real estate\nNot now']);
  assert.equal(new Date(pine.closed_at).toISOString(), IMPORTED_AT);
  assert.deepEqual(contactsOf(first, 'Oak Ventures').map((c) => c.full_name).sort(), ['Gil Ram', "Noa O'Hara"]);
  assert.equal(one(leadsOf(first, 'Elm Partners'), 'one').owner_id, OMER);
  const spruce = one(leadsOf(first, 'Spruce Fund'), 'one');
  assert.equal(spruce.owner_id, null);
  assert.equal(spruce.decided_by, SHIR, 'accepted by Shir when it has no owner');
  assert.match(company(first, 'Spruce Fund').notes, /sent 3\/12\/2026 · אחראי: דנה כהן$/);
});

test('funds: contacts confirmed with the job title before the first ". "', () => {
  const noa = one(contactsOf(state.funds.first, 'Oak Ventures').filter((c) => c.full_name === "Noa O'Hara"), 'Noa');
  assert.deepEqual([noa.job_title, noa.linkedin_url, noa.email, noa.status, noa.department, noa.preferred_channel],
    ['General Partner', 'https://linkedin.com/in/noa-ohara', null, 'confirmed', 'other', 'linkedin']);
});

test('funds: an existing company keeps its lead, values and website; its contact is filled only where empty; notes appended once', () => {
  const { start, first } = state.funds;
  const cedarLead = start.leads.find((l) => l.id === 6);
  assert.deepEqual(first.leads.find((l) => l.id === 6), cedarLead, 'the lead is exactly as it was');
  assert.equal(leadsOf(first, 'Cedar Ventures').length, 1);
  const tal = one(contactsOf(first, 'Cedar Ventures'), 'Tal once');
  assert.deepEqual([tal.email, tal.job_title], ['tal@cedar.test', 'CFO'], 'the e-mail kept, the empty job title filled');
  const cedar = company(first, 'Cedar Ventures');
  assert.equal(cedar.industry, 'VC');
  assert.match(cedar.notes, /^Met at a conference\n\nTier B · VC\n/);
  assert.equal(cedar.reapproach, 'approach', 'was empty');
  const birch = company(first, 'Birch Capital');
  assert.equal(birch.reapproach, 'check_first');
  assert.equal(birch.industry, 'unknown', 'an existing company keeps its industry');
  assert.equal(birch.outreach_owner_id, one(leadsOf(first, 'Birch Capital'), 'a lead made').owner_id, "the company follows its lead's owner (R-BOARD-11)");
  assert.equal(one(leadsOf(first, 'Birch Capital'), 'a lead made').approach_step, 'reminder_sent');
});

test('funds: a dated message is one outbound activity on the latest date; none without a date', () => {
  const { first, start } = state.funds;
  const added = first.activities.filter((a) => !start.activities.some((b) => b.id === a.id));
  assert.equal(added.length, 3);
  const oak = one(added.filter((a) => a.company_id === company(first, 'Oak Ventures').id), 'Oak');
  assert.deepEqual([oak.channel, oak.direction, oak.summary, oak.user_id, oak.lead_id, oak.contact_id],
    ['linkedin', 'outbound', 'נשלח 15.12, שוב 18/12', OMER, leadsOf(first, 'Oak Ventures')[0].id,
      contactsOf(first, 'Oak Ventures').find((c) => c.full_name === "Noa O'Hara").id]);
  assert.equal(new Date(oak.occurred_at).toISOString(), '2026-12-18T12:00:00.000Z');
  const birch = one(added.filter((a) => a.company_id === 10), 'Birch');
  assert.deepEqual([birch.channel, new Date(birch.occurred_at).toISOString()], ['linkedin', '2026-12-01T12:00:00.000Z']);
  const spruce = one(added.filter((a) => a.company_id === company(first, 'Spruce Fund').id), 'Spruce');
  assert.deepEqual([spruce.channel, spruce.user_id], ['email', null]);
  assert.equal(added.filter((a) => a.company_id === company(first, 'Elm Partners').id).length, 0, 'a meeting row: no message activity');
  assert.equal(first.tasks.length, start.tasks.length, 'no tasks');
});

test('funds: the exclusion list stays as it was, but for the database linking an entry to a new company of its name', () => {
  const { start, first, linked } = state.funds;
  assert.equal(first.exclusions.length, start.exclusions.length);
  assert.equal(linked, 1, 'the fund Willow Tech has the name key of the unlinked company entry #1 (trigger link_company_exclusion)');
  const willow = company(first, 'Willow Tech');
  for (const entry of start.exclusions) {
    assert.deepEqual(first.exclusions.find((e) => e.id === entry.id), entry.id === 1 ? { ...entry, company_id: willow.id } : entry, `entry #${entry.id}`);
  }
  assert.ok(funds.warnings.some((w) => w.includes('Firm "Willow Tech" (row 11): the firm is on the exclusion list (company, shepha)')));
});

test('excluded: every check holds, a second run changes nothing', () => {
  assert.deepEqual(state.excluded.failures, []);
  assert.deepEqual(changedTables(state.excluded.first, state.excluded.second), []);
});

test('excluded: one new company for the two Willow entries, website from the domain, do not approach, no lead', () => {
  const { first, start, boards } = state.excluded;
  const willow = company(first, 'WILLOW TECH');
  assert.deepEqual([willow.industry, willow.country, willow.origin, willow.website, willow.reapproach, willow.original_disqualification, willow.notes],
    ['unknown', 'Israel', 'manual', 'https://willow.test', 'do_not_approach', "Competitor · On SHEPHA's list",
      "ברשימת ההחרגות (company, shepha): Competitor · On SHEPHA's list"]);
  assert.equal(new Date(willow.created_at).toISOString(), IMPORTED_AT);
  assert.equal(boards.get(willow.id), 'no_lead');
  assert.equal(company(first, 'Rowan Labs').website, null);
  assert.equal(first.companies.length, start.companies.length + 2);
  for (const table of ['leads', 'contacts', 'activities', 'tasks']) assert.deepEqual(first[table], start[table], table);
});

test('excluded: an existing company with an empty reapproach is tagged; one marked otherwise and one already tagged are untouched', () => {
  const { first, start } = state.excluded;
  const gamma = company(first, 'Gamma');
  assert.deepEqual([gamma.reapproach, gamma.original_disqualification, gamma.industry], ['do_not_approach', 'SHEPHA client', 'unknown']);
  assert.deepEqual(first.companies.find((c) => c.id === 6), start.companies.find((c) => c.id === 6), 'Outside Co: marked approach, untouched');
  assert.deepEqual(first.companies.find((c) => c.id === 4), start.companies.find((c) => c.id === 4), 'Delta Metals: already do not approach');
});

test('excluded: no exclusion entry is added, removed or edited; the database links the unlinked company entries to the new companies', () => {
  const { first, start, linked } = state.excluded;
  assert.equal(first.exclusions.length, start.exclusions.length);
  assert.equal(linked, 2);
  const links = { 1: company(first, 'WILLOW TECH').id, 6: company(first, 'Rowan Labs').id };
  for (const entry of start.exclusions) {
    const now = first.exclusions.find((e) => e.id === entry.id);
    assert.deepEqual(now, links[entry.id] ? { ...entry, company_id: links[entry.id] } : entry, `entry #${entry.id}`);
  }
  assert.ok(first.exclusions.filter((e) => e.kind === 'shepha').every((e) => e.company_id === null), 'SHEPHA entries are never linked');
});

test('funds then excluded from the same older snapshot: no duplicate company, a value set by funds is kept', () => {
  const { afterFunds, afterBoth } = state.both;
  assert.equal(afterBoth.companies.filter((c) => c.name_keys.includes('willow tech')).length, 1, 'the fund Willow Tech is found by its name key');
  const willow = company(afterBoth, 'Willow Tech');
  assert.equal(willow.reapproach, 'approach', 'not empty, so not changed');
  assert.equal(afterBoth.companies.length, afterFunds.companies.length + 1, 'only Rowan Labs is new');
});

test('the part rehearsal checks are not empty: a wrong expectation, a stray change or a new exclusion is reported', () => {
  const { start, first, boards } = state.funds;
  const wrong = { ...funds, expectations: funds.expectations.map((e) => (e.nameKey === 'pine capital' ? { ...e, board: 'meeting', reapproach: 'check_first' } : e)) };
  const failures = checkPart(wrong, start, first, boards).failures;
  assert.ok(failures.some((f) => f.includes('Pine Capital') && f.includes('the board shows not_interested, expected meeting')));
  assert.ok(failures.some((f) => f.includes('Pine Capital') && f.includes('reapproach approach, expected check_first')));
  const tampered = {
    ...first,
    companies: first.companies.map((c) => (c.name === 'Outside Co' ? { ...c, notes: 'changed' } : c)),
    leads: first.leads.map((l) => (l.id === 6 ? { ...l, approach_step: 'reminder_sent' } : l)),
    exclusions: [...first.exclusions, { ...first.exclusions[0], id: 99 }],
  };
  const stray = checkPart(funds, start, tampered, boards).failures;
  assert.ok(stray.some((f) => f.includes('Outside Co') && f.includes('not in this part but changed')));
  assert.ok(stray.some((f) => f.includes('leads #6 was there before and changed')));
  assert.ok(stray.some((f) => f.includes('exclusions: 9 rows, was 8')));
});
