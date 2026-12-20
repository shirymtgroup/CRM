// The funds tab's rules, without a database: headers, statuses, a firm's status, owners, reapproach, job titles,
// note dates, contacts and the existing lead that is left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  buildFunds, firmStatus, fundReapproach, fundRowStatus, fundsNotesBlock, isSameFirmMark, jobTitleOf, noteDates, stricterReapproach,
} from '../src/buildFunds.ts';
import { parseFundsTable, readFundsFile } from '../src/fundsSheet.ts';
import { xlsx } from './fixtures.mjs';
import { FUND_COLUMNS, IMPORTED_AT, fundsTable, parseFunds, partsSnapshot } from './partsFixtures.mjs';

const build = (rows, extra = {}) => buildFunds({ rows: parseFunds(rows), snapshot: partsSnapshot(), importedAt: IMPORTED_AT, ...extra });
const firmOf = (result, firm) => result.plans.find((p) => p.firm === firm);

test('columns are found by their header in any order; a missing one stops with its name', () => {
  const [row] = parseFundsTable(fundsTable([{ name: 'Noa Peled', firm: 'Oak Ventures', status: 'LinkedIn sent', email: 'noa@oak.test' }],
    [...FUND_COLUMNS].reverse()));
  assert.deepEqual([row.row, row.name, row.firm, row.status, row.email, row.tier, row.type], [2, 'Noa Peled', 'Oak Ventures', 'LinkedIn sent', 'noa@oak.test', 'B', 'VC']);
  assert.throws(() => parseFundsTable([FUND_COLUMNS.filter((c) => c !== 'Before contacting')]), /no column "Before contacting"/);
  assert.throws(() => parseFundsTable([[...FUND_COLUMNS, 'Firm']]), /two columns named "Firm"/);
  assert.throws(() => parseFundsTable(fundsTable([{ name: null, firm: 'Oak Ventures' }])), /Row 2 \(Oak Ventures\) has a firm but no name/);
  assert.throws(() => parseFundsTable(fundsTable([{ name: 'A', firm: 'Oak Ventures', status: null }])), /no status/);
  const rows = parseFundsTable(fundsTable([{ name: null, firm: null, tier: null, type: null, role: null, angle: null, beforeContacting: null, tomerSince: null, owner: null, status: null }, { name: 'B', firm: 'F' }]));
  assert.deepEqual(rows.map((r) => r.row), [3], 'an empty row is skipped');
});

test('"Tomer connected since": text as written, a date cell as its day; a real .xlsx file, only the funds tab read', async () => {
  const table = fundsTable([{ name: 'Noa Peled', firm: 'Oak Ventures' }, { name: 'Gil Ram', firm: 'Oak Ventures', tomerSince: null }]);
  table[1][FUND_COLUMNS.indexOf('Tomer connected since')] = new Date(Date.UTC(2012, 1, 19));
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'ymt-funds-')), 'tracker.xlsx');
  writeFileSync(file, xlsx({ 'קרנות PE-VC': table, 'חברות': [['חברה']] }));
  const rows = await readFundsFile(file);
  assert.deepEqual(rows.map((r) => r.tomerSince), ['2012-02-19', null]);
  assert.equal(parseFunds([{ name: 'A', firm: 'F', tomerSince: '19 Feb 2012' }])[0].tomerSince, '19 Feb 2012');
  writeFileSync(file, xlsx({ 'Sheet1': [['a']] }));
  await assert.rejects(readFundsFile(file), /no sheet named "קרנות PE-VC"/);
});

test('each status maps to a board status; "אל תפנו" is no status; anything else stops with the row', () => {
  assert.deepEqual(['Not started', 'LinkedIn sent', 'Email sent', 'Reminder sent', 'Call / meeting', 'Not relevant', 'Not interested'].map(fundRowStatus),
    ['not_started', 'linkedin_sent', 'email_sent', 'reminder_sent', 'meeting', 'not_relevant', 'not_interested']);
  for (const text of ['אל תפנו — אותה קרן', 'אל תפנו - אותה קרן', ' אל  תפנו–אותה קרן', 'אל־תפנו']) {
    assert.equal(fundRowStatus(text), 'same_firm', text);
    assert.ok(isSameFirmMark(text));
  }
  assert.throws(() => fundRowStatus('Proposal'), /Unknown status "Proposal"/, 'not a funds status');
  assert.throws(() => fundRowStatus('Waiting'), /Unknown status "Waiting"/);
  assert.throws(() => build([{ name: 'A', firm: 'Oak Ventures' }, { name: 'B', firm: 'Oak Ventures', status: 'Maybe later' }]),
    /Row 3 \(B, Oak Ventures\): Unknown status "Maybe later"/);
});

test('a firm takes its most advanced open status; closed only when every row is closed (not interested first)', () => {
  assert.deepEqual(firmStatus(['not_started', 'meeting', 'email_sent']), { status: 'meeting', at: 1 });
  assert.deepEqual(firmStatus(['linkedin_sent', 'reminder_sent', 'reminder_sent']), { status: 'reminder_sent', at: 1 });
  assert.deepEqual(firmStatus(['email_sent', 'linkedin_sent']), { status: 'email_sent', at: 0 });
  assert.deepEqual(firmStatus(['not_interested', 'not_started']), { status: 'not_started', at: 1 }, 'open beats closed');
  assert.deepEqual(firmStatus(['not_relevant', 'linkedin_sent']), { status: 'linkedin_sent', at: 1 });
  assert.deepEqual(firmStatus(['not_relevant', 'not_relevant']), { status: 'not_relevant', at: 0 }, 'all closed');
  assert.deepEqual(firmStatus(['not_relevant', 'not_interested']), { status: 'not_interested', at: 1 });
  assert.deepEqual(firmStatus([]), { status: 'not_started', at: -1 });

  const result = build([
    { name: 'A', firm: 'Oak Ventures', status: 'אל תפנו — אותה קרן' },
    { name: 'B', firm: 'Oak Ventures', status: 'Not interested' },
    { name: 'C', firm: 'Pine Capital', status: 'אל תפנו — אותה קרן' },
  ]);
  assert.equal(firmOf(result, 'Oak Ventures').status, 'not_interested', 'the "אל תפנו" row takes no part');
  assert.equal(firmOf(result, 'Oak Ventures').statusRow.name, 'B');
  assert.equal(firmOf(result, 'Pine Capital').status, 'not_started', 'no status-bearing row');
  assert.equal(firmOf(result, 'Pine Capital').statusRow, null);
  assert.ok(result.warnings.some((w) => w.startsWith('Firm "Pine Capital" (row 4): every row is "אל תפנו')));
  assert.equal(result.totals.sameFirmRows, 2);
  assert.equal(result.totals.contactsCreated, 3, 'every row is a contact');
  assert.match(result.sql, /\nB: Partner\. Leads seed rounds · connected with Tomer since 3 Mar 2015';/);
  assert.equal(firmOf(result, 'Pine Capital').ownerName, 'Shir', 'no status row: the first row\'s owner');
});

test('the lead owner is the owner of the row that gave the status; an owner without a profile is none, counted once', () => {
  const result = build([
    { name: 'A', firm: 'Oak Ventures', status: 'LinkedIn sent', owner: 'שיר' },
    { name: 'B', firm: 'Oak Ventures', status: 'Call / meeting', owner: 'עומר' },
    { name: 'C', firm: 'Oak Ventures', status: 'Call / meeting', owner: 'שיר' },
    { name: 'D', firm: 'Pine Capital', status: 'Email sent', owner: 'דנה כהן', notes: 'Spoke at an event' },
    { name: 'E', firm: 'Pine Capital', status: 'Not started', owner: 'דנה כהן' },
  ]);
  assert.equal(firmOf(result, 'Oak Ventures').ownerName, 'Omer', 'the first row with the winning status');
  assert.equal(firmOf(result, 'Pine Capital').ownerName, null);
  assert.equal(result.totals.ownerlessRows, 2);
  const ownerless = result.warnings.filter((w) => w.includes('no profile'));
  assert.equal(ownerless.length, 1);
  assert.match(ownerless[0], /^2 rows name an owner with no profile \(דנה כהן: 2\)/);
  assert.match(result.sql, /D: Partner\. Leads seed rounds · connected with Tomer since 3 Mar 2015 · Spoke at an event · אחראי: דנה כהן/);
  assert.doesNotMatch(result.sql, /אחראי: שיר|אחראי: עומר/, 'an owner with a profile is not written in the notes');
  assert.throws(() => build([{ name: 'A', firm: 'Oak Ventures', owner: 'שיר' }], { owners: { 'שיר': 'Nobody' } }), /exactly one profile whose display name is "Nobody"/);
  assert.equal(firmOf(build([{ name: 'A', firm: 'Oak Ventures', owner: 'דנה כהן' }], { owners: { 'דנה כהן': 'Omer' } }), 'Oak Ventures').ownerName, 'Omer');
});

test('reapproach: free to approach or already a lead → approach; anything else → check first; the stricter wins', () => {
  assert.equal(fundReapproach('Free to approach (mention Tomer as mutual connection)'), 'approach');
  assert.equal(fundReapproach('Already a YMT lead — continue'), 'approach');
  assert.equal(fundReapproach('JOINT: Tomer opens first, then we follow'), 'check_first');
  assert.equal(fundReapproach('Tomer introduces personally'), 'check_first');
  assert.equal(fundReapproach('Another firm is already in touch'), 'check_first');
  assert.equal(fundReapproach(null), null);
  assert.equal(stricterReapproach(['approach', 'check_first', 'approach']), 'check_first');
  assert.equal(stricterReapproach(['approach', null]), 'approach');
  assert.equal(stricterReapproach([null]), null);
  const result = build([
    { name: 'A', firm: 'Oak Ventures', beforeContacting: 'Free to approach' },
    { name: 'B', firm: 'Oak Ventures', beforeContacting: 'JOINT: Tomer opens first' },
  ]);
  assert.equal(firmOf(result, 'Oak Ventures').reapproach, 'check_first');
  assert.match(result.sql, /Before contacting: Free to approach\nBefore contacting: JOINT: Tomer opens first\nA: /, 'one line per distinct value');
});

test('the notes block: tier and type, the angle, before contacting, then one line per person', () => {
  const rows = parseFunds([
    { name: 'A', firm: 'Oak Ventures', tier: 'A', type: 'PE / growth', role: 'Managing partner', notes: 'Warm' },
    { name: 'B', firm: 'Oak Ventures', tier: 'A', type: 'PE / growth', role: null, tomerSince: null },
  ]);
  assert.equal(fundsNotesBlock(rows, () => false), [
    'Tier A · PE / growth', 'YMT angle: Portfolio growth', 'Before contacting: Free to approach (mention Tomer)',
    'A: Managing partner · connected with Tomer since 3 Mar 2015 · Warm', 'B',
  ].join('\n'));
});

test('the job title is the role before the first ". "; cut at 150 characters', () => {
  assert.equal(jobTitleOf('General Partner. Focus on fintech. Ex-bank'), 'General Partner');
  assert.equal(jobTitleOf('Managing Director'), 'Managing Director');
  assert.equal(jobTitleOf('M.Sc. founder'), 'M.Sc', 'the first ". " decides');
  assert.equal(jobTitleOf(null), null);
  const result = build([{ name: 'A', firm: 'Oak Ventures', role: `${'x'.repeat(160)}. More` }]);
  assert.ok(result.warnings.some((w) => w.includes('job title is longer than 150')));
  assert.match(result.sql, new RegExp(`'${'x'.repeat(150)}', 'other'`));
});

test('note dates: D.M or D/M with an optional year; not numbers with units', () => {
  assert.deepEqual(noteDates('נשלח 15.12, תזכורת 20.12', 2026), ['2026-12-15', '2026-12-20']);
  assert.deepEqual(noteDates('sent 17/12/2025 and 3/1/26', 2026), ['2025-12-17', '2026-01-03']);
  assert.deepEqual(noteDates('9.12.26 call', 2026), ['2026-12-09']);
  assert.deepEqual(noteDates('fund of $1.5B, 2.5% fee, 3.5M ticket, 31.2 is not a day, 12.13 neither', 2026), []);
  assert.deepEqual(noteDates(null, 2026), []);
});

test('a message activity only when the notes date it: the latest date up to the import day; none without one', () => {
  const result = build([
    { name: 'A', firm: 'Oak Ventures', status: 'LinkedIn sent', notes: 'נשלח 15.12, שוב 18/12' },
    { name: 'B', firm: 'Oak Ventures', status: 'Reminder sent', notes: 'reminder sent' },
    { name: 'C', firm: 'Pine Capital', status: 'Email sent', notes: 'sent 2/12/2026, call planned 28.12' },
    { name: 'D', firm: 'Pine Capital', status: 'Not started', notes: 'draft ready 1.12' },
    { name: 'E', firm: 'Elm Partners', status: 'Call / meeting', notes: 'met 10.12' },
  ]);
  const activity = (firm, name) => firmOf(result, firm).rows.find((r) => r.row.name === name).activity;
  assert.deepEqual(activity('Oak Ventures', 'A'), { kind: 'insert', day: '2026-12-18', channel: 'linkedin' });
  assert.equal(activity('Oak Ventures', 'B'), null, 'no date, no activity');
  assert.deepEqual(activity('Pine Capital', 'C'), { kind: 'insert', day: '2026-12-02', channel: 'email' }, 'a date after the import day is not used');
  assert.ok(result.warnings.some((w) => w.includes('2026-12-28, after the import day 2026-12-20')));
  assert.equal(activity('Pine Capital', 'D'), null, 'not a message status');
  assert.equal(activity('Elm Partners', 'E'), null);
  assert.equal(result.totals.activitiesCreated, 2);
  assert.match(result.sql, /'linkedin', 'outbound', 'נשלח 15\.12, שוב 18\/12', '2026-12-18T12:00:00Z'::timestamptz/);
  assert.equal(build([{ name: 'A', firm: 'F', status: 'Reminder sent', notes: '1.12' }]).plans[0].rows[0].activity.channel, 'linkedin');
});

test('contacts: invalid e-mail or LinkedIn left out with a warning; a do-not-contact address warns; the contact stays', () => {
  const result = build([
    { name: 'A', firm: 'Oak Ventures', email: 'a@', linkedin: 'not a profile' },
    { name: 'B', firm: 'Oak Ventures', email: 'Blocked@Oak.test', linkedin: 'linkedin.com/in/blocked-person' },
  ]);
  assert.ok(result.warnings.some((w) => w.includes('Row 2 (A, Oak Ventures): the e-mail "a@" is not an address; left out.')));
  assert.ok(result.warnings.some((w) => w.includes('"not a profile" is not a LinkedIn address')));
  assert.ok(result.warnings.some((w) => w.includes('Row 3 (B, Oak Ventures): the contact\'s email is on the do-not-contact list')));
  assert.ok(result.warnings.some((w) => w.includes('Row 3 (B, Oak Ventures): the contact\'s linkedin is on the do-not-contact list')));
  assert.equal(result.totals.contactsCreated, 2);
  assert.match(result.sql, /'A', 'Partner', 'other', null, null,\s+null, 'confirmed'/);
  assert.match(result.sql, /'B', 'Partner', 'other', 'blocked@oak\.test', 'https:\/\/linkedin\.com\/in\/blocked-person',\s+'email', 'confirmed'/);
});

test('an existing company with a lead: the lead is left alone with a warning; its contact filled only where empty', () => {
  const result = build([
    { name: 'Tal Oren', firm: 'Cedar Ventures', status: 'Not interested', email: 'other@cedar.test', role: 'CFO. Ex-bank' },
    { name: 'New Person', firm: 'Cedar Ventures', status: 'Not interested' },
    { name: 'A', firm: 'Birch Capital', beforeContacting: 'JOINT: Tomer opens first' },
  ]);
  const cedar = firmOf(result, 'Cedar Ventures');
  assert.equal(cedar.companyId, 9);
  assert.deepEqual(cedar.lead, { kind: 'kept', id: 6, board: 'email_sent' });
  assert.ok(result.warnings.some((w) => w.includes('Firm "Cedar Ventures" (rows 2, 3): the company already has a lead (#6, email_sent); it is left as it is')));
  assert.deepEqual(cedar.rows.map((r) => r.contact), ['fill', 'insert']);
  assert.equal(result.totals.contactsFilled, 1);
  assert.equal(cedar.notes, 'appended');
  assert.equal(result.expectations.find((e) => e.companyId === 9).board, 'email_sent');
  const birch = firmOf(result, 'Birch Capital');
  assert.deepEqual([birch.companyId, birch.lead.kind, birch.notes, birch.reapproachChange], [10, 'insert', 'appended', 'check_first']);
  assert.equal(result.totals.matchedCompanies, 2);
  assert.equal(result.totals.leadsCreated, 1);
  assert.doesNotMatch(result.sql, /update public\.leads/, 'no lead is ever updated');
});

test('one firm on two rows with different spellings, or matching two CRM companies', () => {
  const result = build([{ name: 'A', firm: 'Oak Ventures' }, { name: 'B', firm: 'OAK VENTURES Ltd' }]);
  assert.equal(result.totals.firms, 1);
  assert.ok(result.warnings.some((w) => w.includes('written "Oak Ventures", "OAK VENTURES Ltd"')));
  const snap = partsSnapshot();
  snap.companies.push({ ...snap.companies.at(-1), id: 11, name: 'Birch Capital Group', name_keys: ['birch capital group', 'birch capital'] });
  const twice = buildFunds({ rows: parseFunds([{ name: 'A', firm: 'Birch Capital' }]), snapshot: snap, importedAt: IMPORTED_AT });
  assert.match(twice.plans[0].leftOut, /more than one CRM company \(#10 Birch Capital, #11 Birch Capital Group\)/);
  assert.doesNotMatch(twice.sql, /Birch/);
});

test('the SQL is deterministic, has no now(), and is one transaction', () => {
  const rows = [{ name: 'A', firm: 'Oak Ventures', status: 'LinkedIn sent', notes: '1.12' }];
  assert.equal(build(rows).sql, build(rows).sql);
  assert.doesNotMatch(build(rows).sql, /now\(\)/);
  assert.match(build(rows).sql, /^-- Funds tab import/);
  assert.match(build(rows).sql, /\nbegin;\n[\s\S]*\ncommit;\n+$/);
  assert.match(build(rows).report, /^# Funds tab import[\s\S]*## Firms\n\n- Rows 2 · Oak Ventures · linkedin_sent: new company \(reapproach approach\); new lead linkedin_sent, owner Shir \(row 2\)/);
});

test('sameFirm: a person listed under another name of the same fund joins that fund\'s company', () => {
  const rows = [
    { name: 'Noa Peled', firm: 'Oak Ventures', status: 'Reminder sent' },
    { name: 'Gil Raz', firm: 'Oak Investors Club', status: 'אל תפנו — אותה קרן' },
  ];
  const apart = build(rows);
  assert.equal(apart.totals.firms, 2, 'without the option the other name is its own company');
  const joined = build(rows, { sameFirm: { 'Oak Investors Club': 'Oak Ventures' } });
  assert.equal(joined.totals.firms, 1);
  assert.equal(joined.totals.contactsCreated, 2);
  const plan = firmOf(joined, 'Oak Ventures');
  assert.equal(plan.status, 'reminder_sent');
  assert.equal(firmOf(joined, 'Oak Investors Club'), undefined);
  assert.ok(!joined.sql.includes("'Oak Investors Club'"), 'no company under the other name');
  assert.throws(() => build(rows, { sameFirm: { 'Oak Investors Club': 'Elm Capital' } }), /no row of the sheet has the firm "Elm Capital"/);
  assert.throws(() => build(rows, { sameFirm: { 'Birch Partners': 'Oak Ventures' } }), /no row is written under/);
});
