// Reading the sheet: columns by header, calendar dates without a day shift, a real .xlsx file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { calendarDate, parseTrackerTable, readTrackerFile } from '../src/sheet.ts';
import { COLUMNS, sheetTable, xlsx } from './fixtures.mjs';

test('columns are found by their header, in any order', () => {
  const shuffled = [...COLUMNS].reverse();
  const [row] = parseTrackerTable(sheetTable([{ name: 'Acme', status: 'Proposal', email: 'a@acme.example', touches: 2 }], shuffled));
  assert.equal(row.name, 'Acme');
  assert.equal(row.status, 'Proposal');
  assert.equal(row.email, 'a@acme.example');
  assert.equal(row.touches, 2);
  assert.equal(row.row, 2);
});

test('a missing column stops with its name; a row without a name is skipped; cells are trimmed', () => {
  assert.throws(() => parseTrackerTable([COLUMNS.filter((c) => c !== 'אחראי')]), /"אחראי"/);
  const rows = parseTrackerTable(sheetTable([{ name: '  Acme  ', notes: '   ' }, { name: null }, { name: 'Beta' }]));
  assert.deepEqual(rows.map((r) => [r.row, r.name, r.notes]), [[2, 'Acme', null], [4, 'Beta', null]]);
});

test('a bad date or count stops with the row and column', () => {
  assert.throws(() => parseTrackerTable(sheetTable([{ name: 'Acme', lastTouch: 'next week' }])), /Row 2 \(Acme\), column "נגיעה אחרונה"/);
  assert.throws(() => parseTrackerTable(sheetTable([{ name: 'Acme', touches: 'many' }])), /column "נגיעות"/);
  assert.throws(() => parseTrackerTable(sheetTable([{ name: 'Acme', status: null }])), /no status/);
});

test('dates are calendar dates in Israel: strings, Dates at midnight UTC or Israel time, Excel numbers', () => {
  assert.equal(calendarDate('2026-10-22'), '2026-10-22');
  assert.equal(calendarDate(' 2026-1-5 '), '2026-01-05');
  assert.equal(calendarDate('2026-10-22T00:00:00'), '2026-10-22');
  assert.equal(calendarDate('22/10/2026'), '2026-10-22');
  assert.equal(calendarDate('5.1.2026'), '2026-01-05');
  // read-excel-file makes a Date at midnight UTC.
  assert.equal(calendarDate(new Date(Date.UTC(2026, 9, 22))), '2026-10-22');
  // Midnight in Israel is the evening before in UTC (summer and winter time).
  assert.equal(calendarDate(new Date('2026-10-21T21:00:00Z')), '2026-10-22');
  assert.equal(calendarDate(new Date('2026-12-19T22:00:00Z')), '2026-12-20');
  assert.equal(calendarDate(46317), '2026-10-22');
  assert.equal(calendarDate(null), null);
  assert.equal(calendarDate(''), null);
  assert.throws(() => calendarDate('2026-02-30'), /not a date/);
  assert.throws(() => calendarDate(new Date('x')), /invalid/);
});

test('a real .xlsx file: only the tracker sheet is read, date cells keep their day', async () => {
  const table = sheetTable([{ name: 'Acme', status: 'Email sent', addedOn: '2026-11-08' }]);
  table[1][COLUMNS.indexOf('נגיעה אחרונה')] = new Date(Date.UTC(2026, 9, 22));
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'ymt-tracker-')), 'tracker.xlsx');
  writeFileSync(file, xlsx({ 'קרנות PE-VC': [['קרן'], ['Fund One']], 'חברות': table, 'הסבר': [['x']] }));
  const rows = await readTrackerFile(file);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Acme');
  assert.equal(rows[0].lastTouch, '2026-10-22');
  assert.equal(rows[0].addedOn, '2026-11-08');

  const other = path.join(path.dirname(file), 'other.xlsx');
  writeFileSync(other, xlsx({ 'Sheet1': [['a']] }));
  await assert.rejects(readTrackerFile(other), /no sheet named "חברות"/);
});
