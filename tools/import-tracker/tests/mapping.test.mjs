// The mapping rules, without a database: statuses, matching, owners, mandates, notes, addresses, SQL escaping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildImport, cleanEmail, cleanLinkedin, cleanPhone, cleanWebsite, mandateCodes, mergedNotes, sheetNotes, sheetReapproach, sheetStatus,
} from '../src/buildImport.ts';
import { literal, BLOCK_TAG } from '../src/sql.ts';
import { parseTrackerTable } from '../src/sheet.ts';
import { COLUMNS, IMPORTED_AT, parseRows, sheetTable, snapshot } from './fixtures.mjs';

const build = (rows, extra = {}) => buildImport({ rows: parseRows(rows), snapshot: snapshot(), importedAt: IMPORTED_AT, ...extra });
const planOf = (result, name) => result.plans.find((p) => p.row.name === name);

test('each sheet status maps to one tracker status; dashes and case do not matter; unknown stops', () => {
  assert.deepEqual(['Not started', 'LinkedIn sent', 'Email sent', 'Reminder sent', 'Call / meeting', 'Proposal', 'Not interested',
    'Closed — no response', 'Not relevant'].map(sheetStatus),
  ['not_started', 'linkedin_sent', 'email_sent', 'reminder_sent', 'meeting', 'proposal', 'not_interested', 'no_answer', 'not_relevant']);
  assert.equal(sheetStatus('closed - no  response'), 'no_answer');
  assert.equal(sheetStatus('Closed – no response'), 'no_answer');
  assert.throws(() => sheetStatus('Won'), /Unknown status "Won"/);
  assert.throws(() => build([{ name: 'New One', status: 'Maybe' }]), /Unknown status/);
});

test('reapproach and mandate codes', () => {
  assert.equal(sheetReapproach('לפנות'), 'approach');
  assert.equal(sheetReapproach('לבדוק'), 'check_first');
  assert.equal(sheetReapproach('לא  לפנות'), 'do_not_approach');
  assert.equal(sheetReapproach(null), null);
  assert.throws(() => sheetReapproach('אולי'), /Unknown "פנייה מחדש"/);
  assert.deepEqual(mandateCodes('SH1'), ['SH1']);
  assert.deepEqual(mandateCodes('SH1 + SH3'), ['SH1', 'SH3']);
  assert.deepEqual(mandateCodes('SH3'), ['SH3']);
  assert.deepEqual(mandateCodes('sh1+SH1'), ['SH1']);
  assert.deepEqual(mandateCodes(null), []);
  assert.throws(() => mandateCodes('SH1 + India deal'), /not a template code/);
});

test('a sheet company is new, matched by name key, or matched by website domain', () => {
  const result = build([
    { name: 'Alpha Systems', website: 'alpha.test' },   // name key (the legal suffix is ignored)
    { name: 'גמא בע"מ', website: 'https://www.gamma.test/about' }, // domain only
    { name: 'Brand New', website: 'brandnew.test' },
  ]);
  assert.equal(planOf(result, 'Alpha Systems').companyId, 1);
  assert.equal(planOf(result, 'גמא בע"מ').companyId, 3);
  assert.equal(planOf(result, 'Brand New').companyId, null);
  assert.ok(result.warnings.some((w) => w.includes('by its website only')));
  assert.equal(result.totals.newCompanies, 1);
  assert.equal(result.totals.matchedCompanies, 2);
});

test('two different CRM candidates, or two rows for one company: left out with a warning', () => {
  const result = build([
    { name: 'Twin Two', website: 'twins.test' },
    { name: 'Alpha Systems' },
    { name: 'Alpha Systems Inc.' },
    { name: 'Fresh' },
    { name: 'fresh ltd' },
  ]);
  assert.match(planOf(result, 'Twin Two').leftOut, /more than one CRM company \(#8 Twin Two, #7 Twin One\)/);
  assert.match(planOf(result, 'Alpha Systems Inc.').leftOut, /same CRM company \(#1\) as row 3/);
  assert.match(planOf(result, 'fresh ltd').leftOut, /same name key as row 5/);
  assert.equal(result.totals.leftOut, 3);
  assert.equal(result.warnings.filter((w) => w.includes('left out:')).length, 3);
  assert.doesNotMatch(result.sql, /Twin/);
});

test('owners: שיר and עומר by default, overridable, "—" is none, an unknown name or profile stops', () => {
  const result = build([{ name: 'A1', owner: 'שיר' }, { name: 'A2', owner: 'עומר' }, { name: 'A3', owner: '—' }, { name: 'A4', owner: null }]);
  assert.deepEqual(result.plans.map((p) => p.ownerName), ['Shir', 'Omer', null, null]);
  assert.throws(() => build([{ name: 'A5', owner: 'דנה' }]), /unknown owner "דנה".*--owner "דנה=/);
  assert.equal(build([{ name: 'A5', owner: 'דנה' }], { owners: { 'דנה': 'Omer' } }).plans[0].ownerName, 'Omer');
  assert.throws(() => build([{ name: 'A6', owner: 'שיר' }], { owners: { 'שיר': 'Nobody' } }), /exactly one profile whose display name is "Nobody"/);
});

test('notes: the sheet first, the CRM text kept under a separator; equal or empty sheet notes leave them', () => {
  assert.equal(sheetNotes({ notes: 'N', otherContacts: null }), 'N');
  assert.equal(sheetNotes({ notes: 'N', otherContacts: 'Ruth / CFO' }), 'N\n\nאנשי קשר נוספים: Ruth / CFO');
  assert.equal(sheetNotes({ notes: null, otherContacts: 'Ruth' }), 'אנשי קשר נוספים: Ruth');
  assert.equal(sheetNotes({ notes: null, otherContacts: null }), null);
  assert.equal(mergedNotes(null, 'old'), 'old');
  assert.equal(mergedNotes('new', null), 'new');
  assert.equal(mergedNotes('new', '  '), 'new');
  assert.equal(mergedNotes('same', 'same'), 'same');
  const merged = mergedNotes('new', 'old');
  assert.equal(merged, 'new\n\n— לפני הייבוא מהגיליון —\nold');
  assert.equal(mergedNotes('new', merged), merged, 'merging again changes nothing');
  assert.equal(mergedNotes('x'.repeat(3000), 'y'.repeat(3000)), 'y'.repeat(3000), 'over 5,000 characters: the CRM text stays');
});

test('websites, e-mails, LinkedIn addresses and phones are cleaned or left out', () => {
  assert.equal(cleanWebsite('acme-implants.test'), 'https://acme-implants.test');
  assert.equal(cleanWebsite('https://www.Acme.co.il/he'), 'https://www.Acme.co.il/he');
  assert.equal(cleanWebsite('http://acme.example'), 'http://acme.example');
  for (const bad of ['אין', 'not a site', 'mailto:a@b.com', 'localhost', 'ftp://acme.com']) assert.equal(cleanWebsite(bad), null, bad);
  assert.equal(cleanEmail(' Dana@Acme.Example '), 'dana@acme.example');
  for (const bad of ['tel:+972%2050-000-0000', 'dana@', 'dana acme@x.com', 'a@b']) assert.equal(cleanEmail(bad), null, bad);
  assert.equal(cleanLinkedin('linkedin.com/in/dana-levi'), 'https://linkedin.com/in/dana-levi');
  assert.equal(cleanLinkedin('https://il.linkedin.com/in/dana'), 'https://il.linkedin.com/in/dana');
  for (const bad of ['לא ענה', '50 000 0000', 'https://www.linkedin.com/', 'https://evil.com/in/x', 'https://notlinkedin.com/in/x']) {
    assert.equal(cleanLinkedin(bad), null, bad);
  }
  assert.equal(cleanPhone('+972 50 000 0001'), '+972 50 000 0001');
  assert.equal(cleanPhone('08-0000000 שלוחה (12)'), '08-0000000 שלוחה (12)');
  assert.equal(cleanPhone('לא ידוע'), null);
  assert.equal(cleanPhone('1'.repeat(41)), null);
});

test('a malformed contact address is left out with a warning; the rest of the row is kept', () => {
  const result = build([{ name: 'New Co', contactName: 'Ruth Cohen', email: 'ruth@', linkedin: 'לא אישר', phone: '050-1234567' }]);
  assert.equal(planOf(result, 'New Co').contact, 'insert');
  assert.ok(result.warnings.some((w) => w.includes('the e-mail "ruth@" is not an address')));
  assert.ok(result.warnings.some((w) => w.includes('"לא אישר" is not a LinkedIn address')));
  assert.match(result.sql, /'Ruth Cohen', null, 'other', null, '050-1234567', null/);
});

test('activity channel: LinkedIn sent → linkedin, else the contact\'s e-mail, else LinkedIn, else email', () => {
  const result = build([
    { name: 'C1', status: 'LinkedIn sent', lastTouch: '2026-12-01', contactName: 'A', email: 'a@c1.example' },
    { name: 'C2', status: 'Email sent', lastTouch: '2026-12-01', contactName: 'B', email: 'b@c2.example', linkedin: 'linkedin.com/in/b' },
    { name: 'C3', status: 'Reminder sent', lastTouch: '2026-12-01', contactName: 'C', linkedin: 'linkedin.com/in/c' },
    { name: 'C4', status: 'Not relevant', lastTouch: '2026-12-01' },
    { name: 'C5', status: 'Not started' },
    // Delta has an outbound activity on 2026-11-10 at 21:30 UTC, which is 2026-11-10 23:30 in Israel.
    { name: 'Delta Metals', status: 'Closed — no response', lastTouch: '2026-11-10' },
    { name: 'Alpha Systems', status: 'Email sent', lastTouch: '2026-12-02', contactName: 'dana levi ' },
  ]);
  const channel = (name) => { const a = planOf(result, name).activity; return a.kind === 'insert' ? a.channel : a.kind; };
  assert.deepEqual(['C1', 'C2', 'C3', 'C4', 'C5', 'Delta Metals'].map(channel), ['linkedin', 'email', 'linkedin', 'email', 'none', 'exists']);
  assert.equal(channel('Alpha Systems'), 'email', 'the existing contact has no e-mail and no LinkedIn: email');
  assert.equal(planOf(result, 'Alpha Systems').contact, 'unchanged');
});

test('next step: a task unless an open one has the same text; a date without a step warns', () => {
  const result = build([
    { name: 'T1', nextStep: 'שיחה ראשונה', nextStepDate: '2026-12-22' },
    { name: 'Delta Metals', status: 'Closed — no response', nextStep: ' Call again ' },
    { name: 'T2', nextStepDate: '2026-12-22' },
  ]);
  assert.equal(planOf(result, 'T1').task, 'insert');
  assert.equal(planOf(result, 'Delta Metals').task, 'exists');
  assert.equal(planOf(result, 'T2').task, 'none');
  assert.ok(result.warnings.some((w) => w.includes('next-step date without a next step')));
  assert.match(result.sql, /'שיחה ראשונה', '2026-12-22'::date, coalesce\(v_owner, v_fallback\), false/);
});

test('leads: a company without a lead gets one; the current lead is updated and the report says how', () => {
  const result = build([
    { name: 'Epsilon', status: 'Proposal' },
    { name: 'Beta Foods', status: 'Email sent' },
    { name: 'Gamma', status: 'Not relevant', closeReason: 'Not our market' },
    { name: 'Delta Metals', status: 'Closed — no response' },
    { name: 'Alpha Systems', status: 'Not interested' },
  ]);
  assert.deepEqual(planOf(result, 'Epsilon').lead, { kind: 'insert', to: 'proposal' });
  const beta = planOf(result, 'Beta Foods').lead;
  assert.equal(beta.fromFields, 'needs_review/none');
  assert.equal(beta.toFields, 'open/approach/email_sent');
  assert.ok(beta.changes.includes('decided_at') && beta.changes.includes('deal_model'));
  assert.equal(planOf(result, 'Gamma').lead.toFields, 'lost/approach/not_relevant');
  assert.equal(planOf(result, 'Delta Metals').lead.changes.length, 0, 'already lost / no answer');
  assert.equal(result.totals.leadsUnchanged, 1);
  assert.equal(result.totals.transitions['open/approach → lost/approach/not_interested'], 1);
  assert.match(result.report, /Row 3 · Beta Foods · email_sent: company #2.*lead #2 needs_review\/none → open\/approach\/email_sent/);
});

test('SQL literals: quotes doubled, Hebrew, backslashes and newlines kept, arrays typed, the block tag refused', () => {
  assert.equal(literal("O'Brien"), "'O''Brien'");
  assert.equal(literal('שורה א\nשורה \\ ב'), "'שורה א\nשורה \\ ב'");
  assert.equal(literal(null), 'null');
  assert.equal(literal(['SH1', 'SH3']), "array['SH1', 'SH3']::text[]");
  assert.equal(literal([]), 'array[]::text[]');
  assert.throws(() => literal(`x ${BLOCK_TAG} y`), /ends the import's SQL blocks/);
});

test('dates from a Date cell or a string give the same SQL day; never shifted', () => {
  const fromString = build([{ name: 'D3', lastTouch: '2026-10-22', status: 'Email sent' }]).sql;
  const rows = parseRows([{ name: 'D3', status: 'Email sent' }]);
  for (const cell of [new Date(Date.UTC(2026, 9, 22)), new Date('2026-10-21T21:00:00Z')]) {
    const table = sheetTable([{ name: 'D3', status: 'Email sent' }]);
    table[1][COLUMNS.indexOf('נגיעה אחרונה')] = cell;
    const sql = buildImport({ rows: parseTrackerTable(table), snapshot: snapshot(), importedAt: IMPORTED_AT }).sql;
    assert.equal(sql, fromString);
  }
  assert.match(fromString, /'2026-10-22'::date\)[\s\S]*'2026-10-22T12:00:00Z'::timestamptz/);
  assert.equal(rows[0].lastTouch, null);
});

test('the SQL is deterministic and carries no now() of its own', () => {
  const rows = [{ name: 'D1', addedOn: '2026-11-08', lastTouch: '2026-11-20', status: 'Not relevant' }, { name: 'D2' }];
  assert.equal(build(rows).sql, build(rows).sql);
  assert.doesNotMatch(build(rows).sql, /now\(\)/);
  assert.match(build(rows).sql, /'2026-11-08T12:00:00Z'::timestamptz/);
  assert.match(build(rows).sql, /^-- Tracker sheet import/);
  assert.match(build(rows).sql, /\nbegin;\n[\s\S]*\ncommit;\n+$/);
});
