// The excluded part's rules, without a database: grouping by name key, the name chosen, matching, the report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildExcluded, disqualificationOf, excludedGroups, exclusionNote } from '../src/buildExcluded.ts';
import { IMPORTED_AT, partsSnapshot } from './partsFixtures.mjs';

const build = (snap = partsSnapshot()) => buildExcluded({ snapshot: snap, importedAt: IMPORTED_AT });
const planOf = (result, name) => result.plans.find((p) => p.group.name === name);

test('company and shepha entries with one name key are one company; the shepha spelling wins; other kinds are ignored', () => {
  const groups = excludedGroups(partsSnapshot().exclusions);
  assert.deepEqual(groups.map((g) => g.name), ['WILLOW TECH', 'Gamma', 'Outside Co', 'Delta Metals', 'Rowan Labs']);
  const willow = groups[0];
  assert.deepEqual(willow.entries.map((e) => e.id), [1, 2]);
  assert.deepEqual(willow.kinds, ['company', 'shepha']);
  assert.deepEqual(willow.reasons, ['Competitor', "On SHEPHA's list"]);
  assert.equal(willow.website, 'https://willow.test', 'the website from the domain');
  assert.equal(disqualificationOf(willow), "Competitor · On SHEPHA's list");
  assert.equal(exclusionNote(willow), "ברשימת ההחרגות (company, shepha): Competitor · On SHEPHA's list");
  assert.equal(exclusionNote({ kinds: ['company'], reasons: [] }), 'ברשימת ההחרגות (company)');
  assert.equal(disqualificationOf({ reasons: [] }), null);
  assert.equal(disqualificationOf({ reasons: ['x'.repeat(300), 'y'.repeat(300)] }).length, 500);
  const firstById = excludedGroups([{ id: 9, kind: 'company', name: 'Second Spelling', name_key: 'k' }, { id: 3, kind: 'company', name: 'First Spelling', name_key: 'k' }]);
  assert.equal(firstById[0].name, 'First Spelling', 'no shepha entry: the oldest entry');
});

test('new, tagged, already "do not approach", and marked otherwise', () => {
  const result = build();
  assert.deepEqual(result.plans.map((p) => [p.group.name, p.companyId, p.action]), [
    ['WILLOW TECH', null, 'create'],
    ['Gamma', 3, 'tag'],
    ['Outside Co', 6, 'marked otherwise'],
    ['Delta Metals', 4, 'already'],
    ['Rowan Labs', null, 'create'],
  ]);
  assert.deepEqual(result.totals, {
    entries: 6, companies: 5, newCompanies: 2, tagged: 1, alreadyDoNotApproach: 1, markedOtherwise: 1, disqualificationsFilled: 1, leftOut: 0,
  });
  assert.equal(planOf(result, 'Gamma').fillsDisqualification, true);
  assert.doesNotMatch(result.sql, /v_company := 6;|v_company := 4;/, 'a company marked before is not written');
  assert.match(result.sql, /'WILLOW TECH', 'unknown', 'Israel', 'https:\/\/willow\.test', null, 'ברשימת ההחרגות \(company, shepha\): Competitor · On SHEPHA''s list', 'manual', 'do_not_approach',\s+'Competitor · On SHEPHA''s list'/);
  assert.match(result.sql, /'Rowan Labs', 'unknown', 'Israel', null, null, 'ברשימת ההחרגות \(company\)', 'manual', 'do_not_approach',\s+null/);
  assert.doesNotMatch(result.sql, /exclusions (set|values)|into public\.exclusions|update public\.exclusions|delete from public\.exclusions/);
  assert.doesNotMatch(result.sql, /public\.(leads|contacts|activities|tasks)/);
});

test('the report lists the companies marked otherwise with their reapproach and board status', () => {
  const { report } = build();
  assert.match(report, /## Excluded, but marked otherwise\n\n- Outside Co · company #6 · reapproach approach · board not_started · lists: company \(Asked not to be contacted\)\n/);
  assert.match(report, /- WILLOW TECH · company \+ shepha \(2 entries\): new company \(https:\/\/willow\.test\)/);
  assert.match(report, /- Gamma · shepha \(1 entry\): company #3 tagged do not approach, original disqualification filled in \(board rejected\)/);
});

test('matching: an entry\'s link first, else name key or domain; two candidates are left out', () => {
  const snap = partsSnapshot();
  snap.companies.push({ ...snap.companies.at(-1), id: 12, name: 'Willow Holdings', name_keys: ['willow holdings'], website: 'https://www.willow.test/about' });
  const byDomain = build(snap);
  assert.equal(planOf(byDomain, 'WILLOW TECH').companyId, 12);
  assert.ok(byDomain.warnings.some((w) => w.includes('by its website only')));
  snap.companies.push({ ...snap.companies.at(-1), id: 13, name: 'Willow Tech', name_keys: ['willow tech'], website: null });
  const two = build(snap);
  assert.match(planOf(two, 'WILLOW TECH').leftOut, /more than one CRM company \(#12 Willow Holdings, #13 Willow Tech\)/);
  assert.equal(two.totals.leftOut, 1);
  const bad = partsSnapshot();
  bad.exclusions[5].domain = 'not a domain';
  assert.ok(build(bad).warnings.some((w) => w.includes('the domain "not a domain" is not a web address')));
});

test('the SQL is deterministic and one transaction', () => {
  assert.equal(build().sql, build().sql);
  assert.doesNotMatch(build().sql, /now\(\)/);
  assert.match(build().sql, /^-- Excluded companies onto the board/);
  assert.match(build().sql, /\nbegin;\n[\s\S]*\ncommit;\n+$/);
});
