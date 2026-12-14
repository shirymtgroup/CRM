// Builds small old-format databases from the old app's own schema (synthetic rows only), and checks that the old server's
// score and the new computeScore agree on every lead, with every score part at every level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkParity, formatReport, oldScores, oldRowsInNewModel, passed, EXCEPTIONS } from '../src/parity.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const now = new Date('2026-12-01T00:00:00Z');

/**
 * An old-format database with one company and one card per case. A case sets card columns (`card`), the company's
 * website, facts (`[field, url]`), suggested people (`proposals`) and company contacts (`contacts`).
 */
function oldDatabase(cases) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'ymt-parity-')), 'old.db');
  const db = new DatabaseSync(file);
  db.exec(readFileSync(path.join(root, 'server', 'src', 'schema.sql'), 'utf8'));
  db.exec(`
    insert into users (id, username, display_name, password_hash, role) values (1, 'dana', 'Dana', 'x', 'admin');
    insert into services (code, line, name_en, name_he, status, sort) values
      ('IL-1', 'IL', 'One', 'א', 'ready', 1), ('IL-2', 'IL', 'Two', 'ב', 'in_build', 2), ('IL-3', 'IL', 'Three', 'ג', 'in_review', 3),
      ('GL-1', 'GL', 'Four', 'ד', 'not_offered', 4), ('GL-2', 'GL', 'Five', 'ה', 'ready', 5);
    insert into mandates (id, code, name, owner_id, status) values (2, 'SH1', 'Template', 1, 'active');
    insert into mandate_versions (id, mandate_id, version, target_countries, need_types, accept_rule, false_positives, proposed_service, service_codes, change_note, created_by)
      values (5, 2, 1, '["India"]', '["sourcing"]', 'rule', '[]', 'svc', '["IL-1","IL-2","IL-3","GL-1"]', 'first', 1);
    update mandates set current_version_id = 5 where id = 2;
  `);
  const sourceIds = new Map();
  const sourceOf = (url) => {
    if (!sourceIds.has(url)) sourceIds.set(url, Number(db.prepare("insert into sources (url, kind) values (?, 'web')").run(url).lastInsertRowid));
    return sourceIds.get(url);
  };
  const insert = (table, row) => {
    const columns = Object.keys(row);
    return Number(db.prepare(`insert into ${table} (${columns.join(', ')}) values (${columns.map(() => '?').join(', ')})`)
      .run(...columns.map((column) => row[column])).lastInsertRowid);
  };
  cases.forEach((item, index) => {
    const id = index + 1;
    insert('companies', { id, name: `Company ${id}`, industry: 'Food', website: item.website ?? null });
    insert('opportunities', {
      id, company_id: id, mandate_id: 2, mandate_version_id: 5, owner_id: 1, relationship_role: 'client', target_country: 'India',
      need_type: 'sourcing', business_need: `need ${id}`, evidence_source_id: sourceOf(`https://evidence.example/${id}`),
      evidence_date: '2026-11-01', evidence_quote: 'quote', status: 'draft', ...item.card,
    });
    for (const [field, url] of item.facts ?? []) insert('facts', { company_id: id, field, value: 'v', source_id: sourceOf(url) });
    for (const contact of item.contacts ?? []) {
      insert('contacts', { company_id: id, full_name: contact.name ?? `Person ${id}`, department: 'management', created_at: '2026-01-01T00:00:00.000Z', ...contact.row });
    }
    for (const [n, proposal] of (item.proposals ?? []).entries()) {
      insert('contact_proposals', {
        opportunity_id: id, company_id: id, full_name: `Suggested ${n}`, name_key: `suggested ${n}`, job_title: 'CEO',
        source_id: sourceOf(`https://evidence.example/${id}`), quote: 'CEO', ...proposal,
      });
    }
  });
  db.close();
  return file;
}

const freshDay = '2026-11-20T00:00:00.000Z'; // 11 days before `now`
const staleDay = '2026-10-01T00:00:00.000Z'; // 61 days before `now`
const verified = (row) => ({ verified: 1, verified_source: 'https://registry.example/1', ...row });

const CASES = [
  // Subsector: every level, and none given.
  ...['priority', 'shepha_sector', 'accepted_model', 'distributor_or_service', 'unknown', null].map((fit) => ({ card: { subsector_fit: fit } })),
  // Trigger: every kind fresh, and none given.
  ...['distributor_search', 'mou', 'market_office_or_hire', 'regulatory', 'trade_show', 'delegation', 'job_posting', 'statement', 'none', null]
    .map((kind) => ({ card: { trigger_kind: kind } })),
  // Trigger age: exactly 183 days (full), 184 and 214 days (half), exactly 365 days (half), 366 days and older (none); a full timestamp.
  ...['2026-06-01', '2026-05-31', '2026-05-01', '2025-12-01', '2025-11-30', '2025-11-01', '2026-11-01T10:00:00Z']
    .map((date) => ({ card: { trigger_kind: 'job_posting', evidence_date: date } })),
  // Trigger checked live: still live, gone, and a gone trigger that is old anyway.
  { card: { trigger_kind: 'trade_show', trigger_live: 1 } },
  { card: { trigger_kind: 'trade_show', trigger_live: 0 } },
  { card: { trigger_kind: 'statement', trigger_live: 0, evidence_date: '2025-01-01' } },
  // Decision maker: suggested people.
  { proposals: [] },
  { proposals: [{ status: 'dismissed', email: 'a@x.example', created_at: freshDay }] },
  { proposals: [{ status: 'proposed', created_at: freshDay }] },
  { proposals: [{ status: 'proposed', email: 'a@x.example', created_at: staleDay }] },
  { proposals: [{ status: 'proposed', linkedin_url: 'https://linkedin.com/in/a', created_at: freshDay }] },
  { proposals: [{ status: 'proposed', created_at: freshDay }, { status: 'proposed', email: 'b@x.example', created_at: staleDay }] },
  // Decision maker: company contacts (verified, unverified, opted out, no date, phone only, no route).
  { contacts: [{ row: verified({ phone: '+972 3 000', verified_at: freshDay }) }] },
  { contacts: [{ row: verified({ email: 'c@x.example', verified_at: staleDay }) }] },
  // Verified exactly 30 days ago still counts as verified; 30 days and an hour does not.
  { contacts: [{ row: verified({ email: 'c@x.example', verified_at: '2026-11-01T00:00:00.000Z' }) }] },
  { contacts: [{ row: verified({ email: 'c@x.example', verified_at: '2026-10-31T23:00:00.000Z' }) }] },
  { contacts: [{ row: verified({ email: 'c@x.example', verified_at: freshDay, opted_out_at: freshDay }) }] },
  { contacts: [{ row: { email: 'c@x.example' } }] },
  { contacts: [{ row: verified({ verified_at: freshDay }) }] },
  { contacts: [{ row: verified({ email: 'c@x.example', verified_at: null }) }] },
  // Decision maker: a suggestion confirmed the old app's way (a new verified contact with its e-mail, made on the day).
  {
    contacts: [{ name: 'Suggested 0', row: verified({ email: 'd@x.example', verified_at: freshDay, created_at: freshDay }) }],
    proposals: [{ status: 'confirmed', email: 'd@x.example', created_at: staleDay, contact_id: null, decided_at: freshDay }],
    link: true,
  },
  // Offering fit: none given, unknown, another template's, and each status of the template's own.
  ...[null, 'ZZ-9', 'GL-2', 'IL-1', 'IL-2', 'IL-3', 'GL-1'].map((code) => ({ card: { service_code: code } })),
  { card: { service_code: 'IL-1', mandate_version_id: null } },
  // Evidence: none, two hosts per key fact, one key fact on one host, the same host with www, company site, registries.
  { facts: [] },
  { facts: [['revenue', 'https://a.example/1'], ['revenue', 'https://b.example/1'], ['employees', 'https://a.example/2'], ['employees', 'https://c.example/2'], ['sector', 'https://a.example/3']] },
  { facts: [['revenue', 'https://a.example/1'], ['revenue', 'https://b.example/1'], ['export_proof', 'https://a.example/2']] },
  { facts: [['revenue', 'https://a.example/1'], ['revenue', 'https://www.a.example/1']] },
  { website: 'https://www.acme.co.il', facts: [['description', 'https://shop.acme.co.il/about']] },
  { website: 'acme.co.il', facts: [['description', 'https://acme.co.il/about'], ['revenue', 'https://news.example/x']] },
  { facts: [['israel_connection', 'https://www.gov.il/x']] },
  { facts: [['revenue', 'https://maya.tase.co.il/report']] },
  { facts: [['revenue', 'https://www.zaubacorp.com/c']] },
  { facts: [['description', 'not a url']] },
  // Deduction, the floor at zero, rounding of half points and the tier limits.
  { card: { flags: '["lower_priority"]' } },
  { card: { subsector_fit: 'priority', trigger_kind: 'mou', flags: '["lower_priority","weak_evidence"]' } },
  {
    card: { subsector_fit: 'priority', trigger_kind: 'distributor_search', service_code: 'IL-1' },
    proposals: [{ status: 'proposed', email: 'a@x.example', created_at: freshDay }],
    facts: [['revenue', 'https://a.example/1'], ['revenue', 'https://b.example/1']],
  },
  {
    card: { subsector_fit: 'priority', trigger_kind: 'mou', evidence_date: '2026-05-01', service_code: 'IL-2' },
    proposals: [{ status: 'proposed', email: 'a@x.example', created_at: freshDay }], facts: [['revenue', 'https://a.example/1']],
  },
  {
    card: { subsector_fit: 'priority', trigger_kind: 'mou', evidence_date: '2026-05-01', service_code: 'IL-2', flags: '["lower_priority"]' },
    proposals: [{ status: 'proposed', email: 'a@x.example', created_at: freshDay }], facts: [['revenue', 'https://a.example/1']],
  },
  { card: { subsector_fit: 'priority', trigger_kind: 'mou' }, proposals: [{ status: 'proposed', email: 'a@x.example', created_at: freshDay }], facts: [['revenue', 'https://a.example/1'], ['revenue', 'https://b.example/1']] },
  { card: { subsector_fit: 'priority', trigger_kind: 'trade_show' }, proposals: [{ status: 'proposed', email: 'a@x.example', created_at: freshDay }] },
  { card: { subsector_fit: 'priority', trigger_kind: 'trade_show' }, proposals: [{ status: 'proposed', email: 'a@x.example', created_at: staleDay }], facts: [['revenue', 'https://a.example/1']] },
];

/** Links each `link` case's confirmed suggestion to the contact made for it, as the old confirm step did. */
function linkConfirmed(file, cases) {
  const db = new DatabaseSync(file);
  cases.forEach((item, index) => {
    if (item.link) db.prepare('update contact_proposals set contact_id = (select id from contacts where company_id = ?) where company_id = ?').run(index + 1, index + 1);
  });
  db.close();
}

test('every lead scores the same in the old and the new code, with every part at every level', async () => {
  const file = oldDatabase(CASES);
  linkConfirmed(file, CASES);
  const report = await checkParity(file, now);
  assert.equal(report.compared, CASES.length, formatReport(report));
  assert.deepEqual({ identical: report.identical, explained: report.explained, different: report.different, onlyOld: report.onlyOld, onlyNew: report.onlyNew },
    { identical: CASES.length, explained: [], different: [], onlyOld: [], onlyNew: [] }, formatReport(report));
  assert.ok(passed(report));

  // The fixture really reaches every level of every part (read from the old code's own results).
  const old = [...oldScores(file, now).values()];
  const levels = (part) => new Set(old.map((score) => score[`${part}.level`]));
  assert.deepEqual(levels('subsector'), new Set(['priority', 'shepha_sector', 'accepted_model', 'distributor_or_service', 'unknown']));
  assert.deepEqual(levels('trigger'), new Set(['distributor_search', 'mou', 'market_office_or_hire', 'regulatory', 'trade_show', 'delegation', 'job_posting', 'statement', 'none']));
  assert.deepEqual(levels('decision_maker'), new Set(['none', 'named_no_route', 'route_unverified', 'verified_route']));
  // other_mandate appears here already in the new word (RENAMED_LEVEL).
  assert.deepEqual(levels('service'), new Set(['none', 'other_template', 'ready', 'in_build', 'in_review', 'not_offered']));
  assert.deepEqual(levels('evidence'), new Set(['contradicting_or_missing', 'two_sources', 'primary_source', 'secondary_only']));
  assert.deepEqual(new Set(old.map((score) => score['trigger.factor'])), new Set([0, 0.5, 1]));
  assert.deepEqual(new Set(old.map((score) => score.deduction)), new Set([0, 10]));
  assert.deepEqual(new Set(old.map((score) => score.tier)), new Set(['A', 'B', 'C']));
  const totals = new Set(old.map((score) => score.total));
  for (const total of [0, 100, 80, 74, 64]) assert.ok(totals.has(total), `a lead totals ${total}`);
  assert.equal(report.renamed.length, 2, 'the two cards with another template offering');
});

test('deliberate changes of the rewrite are explained by name, and nothing else is', async () => {
  const cases = [
    // A suggestion confirmed onto an existing contact of the same name that has no route and is not verified.
    { contacts: [{ name: 'Suggested 0', row: {} }], proposals: [{ status: 'confirmed', email: 'a@x.example', created_at: freshDay }], link: true },
    // A suggestion confirmed onto a contact that was deleted since.
    { proposals: [{ status: 'confirmed', email: 'a@x.example', created_at: freshDay, contact_id: null }] },
    // An evidence date with a time: 182.75 days old with the time, 183.25 days as a date (6 in the morning, UTC).
    { card: { trigger_kind: 'mou', evidence_date: '2026-06-01T12:00:00Z' } },
    // A verification time without a zone: 29.98 days old as UTC, 30.06 as Israel time.
    { contacts: [{ row: verified({ email: 'c@x.example', verified_at: '2026-11-01 06:30:00' }) }] },
  ];
  const file = oldDatabase(cases);
  linkConfirmed(file, cases);
  const at = new Date('2026-12-01T06:00:00Z');
  const zone = process.env.TZ;
  process.env.TZ = 'Asia/Jerusalem'; // the old code reads zone-less times as the server's local time
  try {
    const report = await checkParity(file, at);
    assert.equal(report.identical, 0, formatReport(report));
    assert.deepEqual(report.different, [], formatReport(report));
    assert.deepEqual(report.explained.map((item) => [item.leadId, item.exceptions]), [
      [1, ['confirmedSuggestionIsItsContact']],
      [2, ['confirmedSuggestionIsItsContact']],
      [3, ['evidenceDateIsADate']],
      [4, ['timesWithoutZoneAreUtc']],
    ], formatReport(report));
    assert.deepEqual(report.explained.map((item) => item.differences.filter((field) => field.endsWith('.level'))),
      [['decision_maker.level'], ['decision_maker.level'], [], ['decision_maker.level']]);
    assert.deepEqual(report.explained[2].differences, ['total', 'trigger.points', 'trigger.factor']);
    assert.ok(passed(report));
    for (const name of Object.keys(EXCEPTIONS)) assert.match(formatReport(report), new RegExp(name));
  } finally {
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  }

  // The exceptions change only the in-memory copy, never the old file.
  const { db } = oldRowsInNewModel(file);
  assert.equal(db.prepare("select count(*) as n from contact_proposals where status = 'dismissed'").get().n, 1);
  db.close();
  const original = new DatabaseSync(file, { readOnly: true });
  assert.equal(original.prepare("select count(*) as n from contact_proposals where status = 'confirmed'").get().n, 2);
  original.close();
});

test('a difference no exception explains fails the check and is printed with its numbers', () => {
  const fields = (total, tier, points) => ({
    total, tier, deduction: 0, has_trigger: false, 'subsector.level': 'priority', 'subsector.points': points, 'trigger.level': 'none',
    'trigger.points': 0, 'trigger.factor': 0, 'decision_maker.level': 'none', 'decision_maker.points': 0, 'service.level': 'none',
    'service.points': 0, 'evidence.level': 'contradicting_or_missing', 'evidence.points': 0,
  });
  const report = {
    now: now.toISOString(), compared: 1, identical: 0, explained: [], renamed: [], onlyOld: [], onlyNew: [],
    different: [{ leadId: 7, old: fields(25, 'C', 25), new: fields(20, 'C', 20), differences: ['total', 'subsector.points'] }],
  };
  assert.equal(passed(report), false);
  const text = formatReport(report);
  assert.match(text, /Different: 1/);
  assert.match(text, /Lead 7: DIFFERENT in total, subsector.points/);
  assert.match(text, /old: total 25, tier C.*subsector priority=25/);
  assert.match(text, /new: total 20, tier C.*subsector priority=20/);
  assert.equal(passed({ ...report, different: [], onlyOld: [3] }), false, 'a card lost in the import fails too');
});
