// Research gates (migration 10; docs/rule-inventory.md R-TPL, R-SES, R-CARD, R-EVI, R-ASG, R-SUG, R-CO-13..18/24, R-EXC,
// R-SHE, R-WL, R-FLOW-20..26, R-VIEW): templates, sessions, the submit gate, exclusions, watch lists, lead steps, metrics.
// The SQL copies of the shared rules (normalize, strong trigger) are checked against packages/domain.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';
import { normalizeDomain, normalizeUrl, normalizeRegistry } from '../../packages/domain/src/normalize.ts';
import { isStrongTrigger } from '../../packages/domain/src/score.ts';

let db;
let owner;
let colleague;
let india;     // template IN1: India, owned by owner
let japan;     // template JP1: Japan, owned by colleague
let orphan;    // template NO1: no owner
const stranger = '00000000-0000-0000-0000-0000000000ff';

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const asOwner = (work) => asRequest(db, person(owner), work);
const asAgent = (work) => asRequest(db, agent(owner), work);
const DENIED = /permission denied/;
const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const json = (value) => JSON.stringify(value);

const criteria = (extra = {}) => ({
  target_countries: ['India'], need_types: ['market_entry_distribution'], accept_rule: 'A clear move into India',
  proposed_service: 'Distributor search', employees_min: 20, employees_max: 2000, revenue_min_usd: 1_000_000,
  revenue_floor_usd: 5_000_000, service_codes: ['IL-1'], ...extra,
});

const saveTemplate = (id, template, crit = null, note = null) =>
  one('select * from save_search_template($1, $2::jsonb, $3::jsonb, $4)', [id, json(template), crit && json(crit), note]);

const startSession = async (claims, template, batch = 10, list = null, lead = null) =>
  asRequest(db, claims, async () => (await one('select start_search_session($1, $2, $3, $4) as r', [template, batch, list, lead])).r);

const submit = (session, lead, claims = agent(owner)) =>
  asRequest(db, claims, async () => (await one('select submit_lead($1, $2::jsonb) as r', [session, json(lead)])).r);

const session = (id) => one('select * from search_sessions where id = $1', [id]);

let counter = 0;
/** A valid finding about a new company; each value of `company` gets a fact citing it. */
function finding(over = {}, company = {}) {
  counter += 1;
  const slug = `firm${counter}`;
  const co = { israel_connection: 'hq_israel', hq_country: 'Israel', export_proof: 'proven', employees_min: 50, employees_max: 80, ...company };
  const fieldOf = (key) => (key.startsWith('employees_') && key !== 'employees_as_of' ? 'employees'
    : key.startsWith('revenue_') ? 'revenue' : key);
  const facts = [...new Set(Object.keys(co).filter((k) => co[k] !== null && !['website', 'description', 'employees_as_of'].includes(k)).map(fieldOf))]
    .map((field) => ({ field, value: String(co[field] ?? 'cited'), source_url: `https://${slug}.co.il/about` }));
  return {
    company_name: `Firm ${counter} Robotics`, website: `https://www.${slug}.co.il`,
    source_url: `https://News.Example.com/${slug}/#top`, source_title: 'Looks for distributors', source_kind: 'web',
    published_on: day(10), quote: 'We are looking for a distributor in India', target_country: 'India',
    need_type: 'market_entry_distribution', relationship_role: 'client', business_need: 'Find a distributor in India',
    verdict: 'match', verdict_reason: 'A clear search for a distributor', trigger_kind: 'distributor_search', subsector_fit: 'priority',
    company: co, facts, ...over,
  };
}

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  colleague = await addMember(db, 'colleague@example.com', 'Colleague');
  await db.query(`insert into offerings (code, line, name_en, name_he, status, sort) values ('IL-1', 'IL', 'One', 'אחת', 'ready', 1)`);
  await asOwner(async () => {
    india = (await saveTemplate(null, { code: 'IN1', name: 'India', owner_id: owner, status: 'active' }, criteria())).id;
    japan = (await saveTemplate(null, { code: 'JP1', name: 'Japan', owner_id: colleague, status: 'active' },
      criteria({ target_countries: ['Japan'], employees_min: null, employees_max: 100 }))).id;
    orphan = (await saveTemplate(null, { code: 'NO1', name: 'Nobody' }, criteria({ target_countries: ['Brazil'] }))).id;
  });
});

// ---------------------------------------------------------------- shared rules in SQL

test('the SQL copies of normalizeDomain, normalizeUrl, normalizeRegistry and isStrongTrigger match packages/domain', async () => {
  const websites = ['https://www.Example.co.il/x', 'shop.example.com', 'http://a.b.example.org.il', 'example.com:8080/a', 'user@host.example.net',
    'www.tase.co.il', 'sub.gov.in', 'a.b.c.co.uk', 'localhost', '', '   ', 'not a url', 'https://x.ltd.uk', 'HTTPS://EXAMPLE.IN', 'ex.co'];
  for (const w of websites) {
    assert.equal((await one('select private.normalize_domain($1) as d', [w])).d, normalizeDomain(w), w);
  }
  const urls = ['https://Ex.com/A/?q=1#frag', 'https://ex.com', 'https://ex.com/', 'HTTP://EX.COM:80/a/', 'https://ex.com:443/a', 'https://ex.com:8443/a',
    'https://u@Ex.com/p', 'https://ex.com/a/b/', 'https://ex.com?x=1'];
  for (const u of urls) {
    assert.equal((await one('select private.normalize_url($1) as u', [u])).u, normalizeUrl(u), u);
  }
  for (const r of ['51-234567-8', '12345', null, '', 'no 513 456 789']) {
    assert.equal((await one('select private.normalize_registry($1) as r', [r])).r, normalizeRegistry(r), String(r));
  }
  const now = new Date();
  for (const kind of ['distributor_search', 'mou', 'market_office_or_hire', 'regulatory', 'trade_show', 'delegation', 'job_posting', 'statement', 'none']) {
    for (const age of [0, 30, 182, 184, 300, 400]) {
      const date = day(age);
      const sql = (await one('select private.is_strong_trigger($1, $2::date, $3) as s', [kind, date, now.toISOString()])).s;
      assert.equal(sql, isStrongTrigger({ trigger_kind: kind, trigger_live: null, evidence_date: date }, now), `${kind} ${age}`);
    }
  }
});

test('summaries are cut at a word; markets come from the target country', async () => {
  const long = 'word '.repeat(200);
  const cut = (await one('select private.summary_text($1, 500) as t', [long])).t;
  assert.ok(cut.length <= 500 && cut.endsWith('…') && !cut.includes('wo…'));
  assert.equal((await one(`select private.summary_text('short', 500) as t`)).t, 'short');
  assert.deepEqual(await one(`select private.market_of(' Vietnam ') as a, private.market_of('India') as b, private.market_of('Peru') as c`),
    { a: 'thailand_vietnam', b: 'india', c: null });
});

// ---------------------------------------------------------------- templates

test('R-TPL: a template starts paused with version 1 "Initial version"; extra needs add "other"', async () => {
  await asOwner(async () => {
    const t = await saveTemplate(null, { code: 'TH1', name: 'Thailand' }, criteria({ need_types: [], extra_needs: ['Find a JV'] }));
    assert.equal(t.status, 'paused');
    assert.equal(t.default_batch, 10);
    const v = await one('select * from search_template_versions where id = $1', [t.current_version_id]);
    assert.equal(v.version, 1);
    assert.equal(v.change_note, 'Initial version');
    assert.deepEqual(v.need_types, ['other']);
    assert.equal(v.created_by, owner);

    // A change of the criteria makes version 2 and needs a note; a plain change does not.
    await assert.rejects(saveTemplate(t.id, {}, criteria()), /change note/);
    const changed = await saveTemplate(t.id, { name: 'Thailand and Vietnam', default_batch: 15 }, criteria({ accept_rule: 'Changed' }), 'Wider');
    const v2 = await one('select * from search_template_versions where id = $1', [changed.current_version_id]);
    assert.deepEqual([v2.version, v2.change_note, v2.accept_rule, changed.name, changed.default_batch], [2, 'Wider', 'Changed', 'Thailand and Vietnam', 15]);
    const renamed = await saveTemplate(t.id, { name: 'TV' });
    assert.equal(renamed.current_version_id, changed.current_version_id);
  });
});

test('R-TPL: templates refuse bad codes, missing owners and bad criteria', async () => {
  await asOwner(async () => {
    await assert.rejects(saveTemplate(null, { code: 'in2', name: 'x' }, criteria()), /code must be 2 to 12 capital/);
    await assert.rejects(saveTemplate(null, { code: 'IN1', name: 'x' }, criteria()), /already exists/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x' }), /needs its criteria/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x', status: 'active' }, criteria()), /active search template needs an owner/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x', owner_id: stranger }, criteria()), /listed person/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x', default_batch: 5 }, criteria()), /10 to 20/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x', colour: 'red' }, criteria()), /unknown field/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x' }, criteria({ target_countries: [] })), /at least one country/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x' }, criteria({ need_types: [] })), /at least one need/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x' }, criteria({ need_types: ['flying'] })), /must be one of/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x' }, criteria({ service_codes: ['XX-9'] })), /Unknown offering code: XX-9/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x' }, criteria({ employees_min: 10, employees_max: 5 })), /employees_min/);
    await assert.rejects(saveTemplate(null, { code: 'IN9', name: 'x' }, criteria({ accept_rule: 'a'.repeat(3001) })), /longer than 3000/);
    await assert.rejects(saveTemplate(india, { code: 'XX1' }), /cannot change/);
    await assert.rejects(saveTemplate(india, { name: null }), /cannot be empty/);
    await assert.rejects(saveTemplate(india, { owner_id: null }), /active search template needs an owner/);
    await assert.rejects(saveTemplate(9999, { name: 'x' }), /was not found/);
    await assert.rejects(one('select set_search_template_status($1, $2)', [orphan, 'active']), /needs an owner/);
    await assert.rejects(one('select set_search_template_status($1, $2)', [orphan, 'stopped']), /active or paused/);
    const paused = await one('select (set_search_template_status($1, $2)).status', [japan, 'paused']);
    assert.equal(paused.status, 'paused');
    await one('select set_search_template_status($1, $2)', [japan, 'active']);
  });
  await asAgent(async () => {
    await assert.rejects(saveTemplate(null, { code: 'AG1', name: 'x' }, criteria()), /Only a signed-in person/);
    await assert.rejects(one('select set_search_template_status($1, $2)', [india, 'paused']), /Only a signed-in person/);
  });
  await asRequest(db, null, async () => {
    await assert.rejects(saveTemplate(null, { code: 'AN1', name: 'x' }, criteria()), DENIED);
  });
});

// ---------------------------------------------------------------- sessions

test('R-SES-01..04: a session is opened for a template with an owner, size 10 to 20, by a person or their agent', async () => {
  await db.query(`insert into companies (name, industry, website) values ('Known Co', 'Food', 'https://known.example.com')`);
  const started = await startSession(agent(owner), india, 12);
  assert.equal(started.session.batch_size, 12);
  assert.equal(started.session.requested_by, owner);
  assert.equal(started.session.via_agent, true);
  assert.equal(started.template.code, 'IN1');
  assert.equal(started.version.accept_rule, 'A clear move into India');
  assert.ok(started.skip.companies.includes('Known Co (example.com)'));
  assert.ok(Array.isArray(started.skip.excluded));
  assert.equal(started.published_after, day(183));

  const byPerson = await startSession(person(owner), india, 20);
  assert.equal(byPerson.session.via_agent, false);
  await assert.rejects(startSession(agent(owner), india, 9), /10 to 20/);
  await assert.rejects(startSession(agent(owner), india, 21), /10 to 20/);
  await assert.rejects(startSession(agent(owner), orphan, 10), /Assign an owner/);
  await assert.rejects(startSession(agent(owner), 9999, 10), /was not found/);
  await assert.rejects(startSession(agent(owner), india, 10, 9999), /Watch list 9999 was not found/);
  await assert.rejects(startSession(person(stranger), india, 10), /Only a listed person/);
  await assert.rejects(startSession(null, india, 10), DENIED);
});

test('R-SES: finishing: finished or failed with an error; an agent only its own; a person also a colleague\'s', async () => {
  const mine = (await startSession(agent(owner), india)).session.id;
  const theirs = (await startSession(agent(colleague), india)).session.id;
  const finish = (claims, id, status, summary = null, error = null) =>
    asRequest(db, claims, async () => one('select * from finish_search_session($1, $2, $3, $4)', [id, status, summary, error]));
  await assert.rejects(finish(agent(owner), theirs, 'finished'), /only its own/);
  await assert.rejects(finish(agent(owner), mine, 'failed'), /needs the error/);
  await assert.rejects(finish(agent(owner), mine, 'open'), /finished or failed/);
  await assert.rejects(finish(null, mine, 'finished'), DENIED);
  const done = await finish(agent(owner), mine, 'finished', 'Found 3');
  assert.deepEqual([done.status, done.summary], ['finished', 'Found 3']);
  assert.ok(done.finished_at);
  await assert.rejects(finish(agent(owner), mine, 'finished'), /closed/);
  const failed = await finish(person(owner), theirs, 'failed', null, 'Search API down');
  assert.deepEqual([failed.status, failed.error], ['failed', 'Search API down']);
});

// ---------------------------------------------------------------- the submit gate

test('submit: a new company and its lead, with the source once, facts, routing to the template owner, and the audit', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  const f = finding({ unknowns: ['ownership'], contacts: [] }, { sector: 'tech_comms', subsector: 'Robotics', registry_number: '51-555555-5' });
  const r = await submit(s, f);
  assert.equal(r.result, 'created');
  assert.equal(r.status, 'needs_review');
  assert.deepEqual(r.flags, []);
  const lead = await one('select * from leads where id = $1', [r.lead_id]);
  const company = await one('select * from companies where id = $1', [r.company_id]);
  assert.deepEqual([company.name, company.origin, company.country, company.industry, company.sector, company.via_agent],
    [f.company_name, 'research', 'Israel', 'Robotics', 'tech_comms', true]);
  assert.deepEqual([company.employees_min, company.employees_max, company.registry_number], [50, 80, '51-555555-5']);
  assert.deepEqual([lead.origin, lead.owner_id, lead.search_template_id, lead.search_session_id, lead.via_agent],
    ['research', owner, india, s, true]);
  assert.equal(lead.originator, 'agent:IN1');
  assert.equal(lead.proposed_service, 'Distributor search');   // the template's when the finding has none
  assert.deepEqual(lead.unknowns, ['ownership', 'revenue']);
  const source = await one('select * from evidence_sources where id = $1', [lead.evidence_source_id]);
  assert.equal(source.url, `https://news.example.com/firm${counter}`);
  assert.equal(source.title, 'Looks for distributors');
  const facts = await all('select field, search_session_id from evidence_facts where company_id = $1 order by field', [company.id]);
  assert.deepEqual(facts.map((x) => x.field), ['employees', 'export_proof', 'hq_country', 'israel_connection', 'registry_number', 'sector', 'subsector']);
  assert.ok(facts.every((x) => Number(x.search_session_id) === Number(s)));
  const audit = await one(`select actor_id, via_agent from audit_log where entity = 'leads' and entity_id = $1 and action = 'insert'`, [String(r.lead_id)]);
  assert.deepEqual(audit, { actor_id: owner, via_agent: true });
  const counts = await session(s);
  assert.deepEqual([counts.companies_checked, counts.candidates_found, counts.cards_created, counts.filtered, counts.duplicates], [1, 1, 1, 0, 0]);
});

test('R-EVI: a value without a fact citing its field is dropped and listed as unknown', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  const f = finding({}, { revenue_usd_min: 9_000_000 });
  f.company.ownership = 'Private';
  f.company.entity_name = 'Not Cited Ltd';
  f.facts = f.facts.filter((x) => x.field !== 'revenue');
  const r = await submit(s, f);
  const company = await one('select * from companies where id = $1', [r.company_id]);
  assert.equal(company.ownership, null);
  assert.equal(company.revenue_usd_min, null);
  assert.equal(company.name, f.company_name);
  const lead = await one('select unknowns from leads where id = $1', [r.lead_id]);
  assert.deepEqual(lead.unknowns, ['ownership', 'revenue']);
});

test('R-CO-14..17: an existing company by domain, registry or name+country; only its empty fields are filled', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  const byDomain = await one(`insert into companies (name, industry, country, website, sector, notes)
    values ('Domain Co', 'Food', 'Israel', 'http://shop.domainco.co.il', 'agri_food', 'Keep') returning id`);
  const r1 = await submit(s, finding({ company_name: 'Domain Company Global', website: 'https://domainco.co.il' },
    { sector: 'tech_comms', subsector: 'Sensors', other_names: ['DC Global'] }));
  assert.equal(r1.result, 'created');
  assert.equal(Number(r1.company_id), Number(byDomain.id));
  const c1 = await one('select * from companies where id = $1', [byDomain.id]);
  assert.deepEqual([c1.name, c1.sector, c1.subsector, c1.notes, c1.industry], ['Domain Co', 'agri_food', 'Sensors', 'Keep', 'Food']);
  assert.ok(c1.other_names.includes('DC Global'));
  assert.equal(c1.employees_min, 50);
  assert.deepEqual(r1.flags, []);

  const byRegistry = await one(`insert into companies (name, industry, country, registry_number, employees_min)
    values ('Registry Co', 'Food', 'Israel', '51-234567-8', 3) returning id`);
  const r2 = await submit(s, finding({ company_name: 'Totally Other Name' }, { registry_number: '512345678' }));
  assert.equal(Number(r2.company_id), Number(byRegistry.id));
  const c2 = await one('select employees_min, employees_max from companies where id = $1', [byRegistry.id]);
  assert.deepEqual([c2.employees_min, c2.employees_max], [3, 80]);   // known value kept, empty one filled; no size gate

  const byName = await one(`insert into companies (name, industry, country) values ('Gamma Tech', 'Tech', 'israel') returning id`);
  const r3 = await submit(s, finding({ company_name: 'Gamma Tech', website: 'https://gamma-other.com' }));
  assert.equal(Number(r3.company_id), Number(byName.id));
  assert.deepEqual(r3.flags, ['possible_duplicate']);

  // The same name in another country is another company.
  await db.query(`insert into companies (name, industry, country) values ('Delta Works', 'Tech', 'Germany')`);
  const r4 = await submit(s, finding({ company_name: 'Delta Works', website: null }, { hq_country: 'India', israel_connection: 'israeli_unit' }));
  const c4 = await one('select country from companies where id = $1', [r4.company_id]);
  assert.equal(c4.country, 'India');
});

test('R-CO-24: a known market status is never replaced by unknown; an unknown one is', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  const company = await one(`insert into companies (name, industry, country, website, markets) values ('Market Co', 'Tech', 'Israel',
    'https://marketco.com', '{"japan": {"status": "exploring", "fit": "fit"}, "china": {"status": "unknown", "fit": "unknown"}}') returning id`);
  await submit(s, finding({ company_name: 'Market Co', website: 'https://marketco.com', markets: [
    { market: 'japan', status: 'distributor', fit: 'fit' },                                                  // no source: unknown
    { market: 'china', status: 'not_active', fit: 'possible', source_url: 'https://marketco.com/china' },
    { market: 'india', status: 'exploring', fit: 'fit', source_url: 'https://marketco.com/india', note: 'trade show' }] }));
  const { markets } = await one('select markets from companies where id = $1', [company.id]);
  assert.equal(markets.japan.status, 'exploring');
  assert.equal(markets.china.status, 'not_active');
  assert.equal(markets.india.note, 'trade show');
  assert.ok(markets.india.checked_at);
});

test('R-SHE, R-EXC-01: SHEPHA and excluded companies are left out before and after classification, and recorded', async () => {
  await asOwner(() => one('select replace_shepha_list($1::jsonb) as n', [json([
    { name: 'Shepha Member', website: 'shepha-member.co.il' }, { name: 'Registry Member', registry_number: '52-000000-1' }])]));
  await asOwner(() => one('select exclude_company($1, $2, $3, $4)', ['Excluded Inc', 'https://excluded.example.org', 'Competitor', 'Ours']));
  const s = (await startSession(agent(owner), india)).session.id;
  const r1 = await submit(s, finding({ company_name: 'Shepha Member' }));
  assert.deepEqual([r1.result, r1.reason], ['skipped', 'shepha_exclusion']);
  const r2 = await submit(s, finding({ company_name: 'Other Name' }, { registry_number: '520000001' }));
  assert.deepEqual([r2.result, r2.reason], ['skipped', 'shepha_exclusion']);
  const r3 = await submit(s, finding({ company_name: 'Something Else', website: 'https://www.excluded.example.org/about' }));
  assert.deepEqual([r3.result, r3.reason], ['skipped', 'excluded']);
  const r4 = await submit(s, finding({ company_name: 'Alias Name' }, { entity_name: 'Excluded Inc' }));
  assert.deepEqual([r4.result, r4.reason], ['skipped', 'excluded']);
  const row = await session(s);
  assert.deepEqual(row.skipped.map((x) => x.reason), ['shepha_exclusion', 'shepha_exclusion', 'excluded', 'excluded']);
  assert.deepEqual([row.skipped[0].company_name, row.skipped[0].via_agent], ['Shepha Member', true]);
  assert.ok(row.skipped[0].source_url.startsWith('https://News.Example.com/'));
  assert.deepEqual([row.filtered, row.cards_created, row.candidates_found], [4, 0, 4]);
});

test('R-CARD-07, R-SES-11: a known initiative or a repeat in the session is a duplicate', async () => {
  const s1 = (await startSession(agent(owner), india)).session.id;
  const f = finding();
  assert.equal((await submit(s1, f)).result, 'created');
  assert.equal((await submit(s1, { ...f, source_url: 'https://other.example.com/x' })).result, 'duplicate');   // same session
  const s2 = (await startSession(agent(owner), india)).session.id;
  assert.equal((await submit(s2, { ...f, need_type: 'other' })).result, 'duplicate');                          // same evidence
  assert.equal((await submit(s2, { ...f, source_url: 'https://another.example.com/y' })).result, 'duplicate'); // same need, same country
  const created = await submit(s2, { ...f, source_url: 'https://third.example.com/z', target_country: 'Japan' });
  assert.equal(created.result, 'created');
  assert.equal((await session(s2)).duplicates, 2);
});

test('R-CARD-04, R-CARD-09..12: stale evidence, no Israeli connection, no export, established market, no match', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  const stale = await submit(s, finding({ published_on: day(200) }));
  assert.deepEqual([stale.reason, stale.detail], ['stale', day(200)]);
  assert.equal((await submit(s, finding({}, { israel_connection: 'none' }))).reason, 'no_israeli_connection');
  assert.equal((await submit(s, finding({}, { export_proof: 'none' }))).reason, 'no_export');
  const established = await submit(s, finding({ markets: [{ market: 'india', status: 'main_market', fit: 'fit', note: 'Big', source_url: 'https://x.com/a' }] }));
  assert.deepEqual([established.reason, established.detail], ['already_established', 'india: main_market – Big']);
  const nomatch = await submit(s, finding({ verdict: 'no_match', verdict_reason: 'Sells only at home' }));
  assert.deepEqual([nomatch.reason, nomatch.detail], ['not_a_match', 'Sells only at home']);
  const distributor = await submit(s, finding({ markets: [{ market: 'india', status: 'distributor', fit: 'fit', source_url: 'https://x.com/b' }] }));
  assert.deepEqual(distributor.flags, ['lower_priority']);
  const deferred = await submit(s, finding({ verdict: 'defer', markets: [{ market: 'india', status: 'distributor', fit: 'fit', source_url: 'https://x.com/c' }] }));
  assert.deepEqual(deferred.flags, []);
});

test('R-CARD-13..16: the size gate for new companies, with and without a strong trigger', async () => {
  const s = (await startSession(agent(owner), india, 20)).session.id;
  assert.equal((await submit(s, finding({}, { employees_min: 5, employees_max: 15 }))).reason, 'below_minimum');
  assert.equal((await submit(s, finding({}, { revenue_usd_min: 500_000 }))).reason, 'below_minimum');
  assert.equal((await submit(s, finding({ trigger_kind: 'statement' }, { revenue_usd_min: 3_000_000 }))).reason, 'below_floor');
  assert.equal((await submit(s, finding({ trigger_kind: 'distributor_search', published_on: day(150) }, { revenue_usd_min: 3_000_000, employees_min: 2, employees_max: 2 }))).result, 'created');
  const strong = await submit(s, finding({}, { revenue_usd_min: 3_000_000 }));
  assert.deepEqual([strong.result, strong.flags], ['created', ['below_floor']]);
  const unknownSize = await submit(s, finding({}, { employees_min: null, employees_max: null }));
  assert.equal(unknownSize.result, 'created');
  // An existing company is not gated.
  await db.query(`insert into companies (name, industry, country, website) values ('Tiny Known', 'Tech', 'Israel', 'https://tiny-known.com')`);
  assert.equal((await submit(s, finding({ company_name: 'Tiny Known', website: 'https://tiny-known.com' }, { employees_min: 1, employees_max: 2 }))).result, 'created');
  const skipped = (await session(s)).skipped.map((x) => x.reason);
  assert.deepEqual(skipped, ['below_minimum', 'below_minimum', 'below_floor']);
});

test('R-ASG: routing by Israeli connection and covering template; flags', async () => {
  const s = (await startSession(agent(owner), india, 20)).session.id;
  const lead = async (r) => one('select status, owner_id, search_template_id, search_template_version_id, flags from leads where id = $1', [r.lead_id]);
  const unknown = await lead(await submit(s, finding({}, { israel_connection: 'unknown' })));
  assert.deepEqual([unknown.status, unknown.owner_id, Number(unknown.search_template_id)], ['manual_assignment', null, india]);
  const other = await lead(await submit(s, finding({}, { israel_connection: 'other_connection' })));
  assert.deepEqual([other.status, other.owner_id, Number(other.search_template_id)], ['needs_review', owner, india]);
  const toJapan = await lead(await submit(s, finding({ target_country: 'japan' })));
  assert.deepEqual([toJapan.status, toJapan.owner_id, Number(toJapan.search_template_id)], ['needs_review', colleague, japan]);
  assert.deepEqual(toJapan.flags, []);
  const bigForJapan = await lead(await submit(s, finding({ target_country: 'Japan' }, { employees_min: 500, employees_max: 900 })));
  assert.deepEqual(bigForJapan.flags, ['outside_preferred_size']);
  const nowhere = await lead(await submit(s, finding({ target_country: 'Peru' })));
  assert.deepEqual([nowhere.status, nowhere.search_template_id, nowhere.owner_id], ['manual_assignment', null, null]);
  const toBrazil = await lead(await submit(s, finding({ target_country: 'Brazil' })));   // NO1 is paused: not tried
  assert.equal(toBrazil.status, 'manual_assignment');
  const weak = await lead(await submit(s, finding({ verdict: 'weak' })));
  assert.deepEqual(weak.flags, ['weak_evidence']);

  const rejectedCo = await one(`insert into companies (name, industry, country, website) values ('Was Rejected', 'Tech', 'Israel', 'https://was-rejected.com') returning id`);
  await db.query(`insert into leads (company_id, origin, status, target_country, need_type, business_need, decision_reason)
    values ($1, 'manual', 'rejected', 'China', 'other', 'Old', 'wrong_market')`, [rejectedCo.id]);
  const again = await submit(s, finding({ company_name: 'Was Rejected', website: 'https://was-rejected.com' }));
  assert.deepEqual(again.flags, ['rejected_before']);
});

test('R-SUG: suggested contacts with a source; e-mails only from the quote and business ones; nobody twice', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  const known = await one(`insert into companies (name, industry, country, website) values ('People Co', 'Tech', 'Israel', 'https://people.co.il') returning id`);
  await db.query(`insert into contacts (company_id, full_name, department, status) values ($1, 'Dana Levi', 'sales', 'confirmed')`, [known.id]);
  const src = 'https://people.co.il/team';
  const r = await submit(s, finding({ company_name: 'People Co', website: 'https://people.co.il', contacts: [
    { full_name: 'Avi Cohen', job_title: 'VP Sales', source_url: src, quote: 'Avi Cohen, VP Sales, avi@people.co.il', email: 'avi@people.co.il', linkedin_url: 'http://www.linkedin.com/in/avi-cohen' },
    { full_name: 'Dana Levi', job_title: 'CEO', source_url: src, quote: 'Dana Levi, CEO' },
    { full_name: 'Moshe Gmail', job_title: 'CTO', source_url: src, quote: 'moshe@gmail.com', email: 'moshe@gmail.com', linkedin_url: 'https://linkedin.com/company/x' },
    { full_name: 'Fourth Person', job_title: 'COO', source_url: src, quote: 'Fourth' }],
    routes: { email: 'info@people.co.il', phone: '+972-3-555', quote: 'Write to info@people.co.il or call +972-3-555', source_url: src,
      linkedin_page_url: 'http://linkedin.com/company/people-co', contact_page_url: 'https://www.people.co.il/contact' } }));
  const contacts = await all(`select full_name, status, email, linkedin_url, lead_id, source_quote, via_agent from contacts
    where company_id = $1 and status = 'suggested' order by id`, [known.id]);
  assert.deepEqual(contacts.map((c) => [c.full_name, c.email, c.linkedin_url]), [
    ['Avi Cohen', 'avi@people.co.il', 'https://www.linkedin.com/in/avi-cohen'], ['Moshe Gmail', null, null]]);
  assert.ok(contacts.every((c) => Number(c.lead_id) === Number(r.lead_id) && c.via_agent));
  const company = await one('select general_email, general_phone, linkedin_page_url, contact_page_url, routes_source_url from companies where id = $1', [known.id]);
  assert.deepEqual(company, { general_email: 'info@people.co.il', general_phone: '+972-3-555',
    linkedin_page_url: 'https://linkedin.com/company/people-co', contact_page_url: 'https://www.people.co.il/contact', routes_source_url: src });

  // A contact without a usable source is left out, the lead stays.
  const r2 = await submit(s, finding({ contacts: [{ full_name: 'No Source', job_title: 'CEO', quote: 'x' }] }));
  assert.equal(r2.result, 'created');
  assert.equal((await one('select count(*)::int n from contacts where lead_id = $1', [r2.lead_id])).n, 0);
});

test('R-CARD-01: an invalid finding is skipped as invalid_result with the reason; the session goes on', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  const bad = await submit(s, { ...finding(), source_url: 'ftp://x' });
  assert.deepEqual([bad.result, bad.reason], ['skipped', 'invalid_result']);
  assert.match(bad.detail, /source_url must be an http/);
  assert.match((await submit(s, { ...finding(), verdict: 'great' })).detail, /verdict must be one of/);
  assert.match((await submit(s, { ...finding(), published_on: day(-3) })).detail, /future/);
  assert.match((await submit(s, { ...finding(), service_code: 'XX-1' })).detail, /service_code/);
  assert.match((await submit(s, { ...finding(), quote: undefined })).detail, /quote is required/);
  assert.match((await submit(s, 'just text')).detail, /must be an object/);
  const row = await session(s);
  assert.equal(row.filtered, 6);
  assert.equal(row.skipped[5].company_name, 'unknown');
  assert.equal(row.status, 'open');
  // Long own-words texts are cut; a service code "none" is no code.
  const ok = await submit(s, finding({ business_need: 'need '.repeat(200), service_code: 'none' }));
  const lead = await one('select business_need, service_code from leads where id = $1', [ok.lead_id]);
  assert.ok(lead.business_need.length <= 500 && lead.business_need.endsWith('…'));
  assert.equal(lead.service_code, null);
});

test('R-SES-10, access: a full session, a closed one, another person\'s, a signed-out caller', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  await assert.rejects(submit(s, finding(), agent(colleague)), /belongs to someone else/);
  await assert.rejects(submit(s, finding(), person(stranger)), /Only a listed person/);
  await assert.rejects(submit(s, finding(), null), DENIED);
  await assert.rejects(submit(9999, finding()), /was not found/);
  assert.equal((await submit(s, finding(), person(owner))).result, 'created');   // the person may submit too
  await db.query('update search_sessions set cards_created = 10 where id = $1', [s]);
  await assert.rejects(submit(s, finding()), /already has its 10 leads/);
  await db.query(`update search_sessions set status = 'finished' where id = $1`, [s]);
  await assert.rejects(submit(s, finding()), /closed/);
});

test('R-CARD-17: the agent records a company it left out itself', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  const entry = await asAgent(async () => (await one('select record_skipped_company($1, $2, $3, $4, $5, $6) as r',
    [s, 'Left Out Ltd', 'unverifiable_source', 'left-out.com', 'Page gone', 'https://left-out.com/news'])).r);
  assert.deepEqual([entry.company_name, entry.reason, entry.via_agent], ['Left Out Ltd', 'unverifiable_source', true]);
  await assert.rejects(asAgent(() => one('select record_skipped_company($1, $2, $3)', [s, 'X', 'bored'])), /skip reason/);
  await assert.rejects(asRequest(db, agent(colleague), () => one('select record_skipped_company($1, $2, $3)', [s, 'X', 'other'])), /someone else/);
  const row = await session(s);
  assert.deepEqual([row.filtered, row.candidates_found, row.companies_checked, row.skipped.length], [1, 1, 1, 1]);
});

test('R-SES-16: researching one lead again updates it, never drops the company, and replaces evidence only when it fits', async () => {
  const s = (await startSession(agent(owner), india)).session.id;
  const f = finding();
  const first = await submit(s, f);
  await db.query(`update leads set trigger_live = true, trigger_checked_at = now(), flags = '["weak_evidence", "possible_duplicate"]' where id = $1`, [first.lead_id]);

  await assert.rejects(startSession(agent(owner), india, 10, null, first.lead_id), /size 1/);
  await assert.rejects(startSession(agent(owner), japan, 1, null, first.lead_id), /its own search template/);
  const again = await startSession(agent(owner), null, null, null, first.lead_id);
  assert.deepEqual([again.session.batch_size, Number(again.session.lead_id)], [1, Number(first.lead_id)]);
  await assert.rejects(startSession(agent(owner), null, 1, null, first.lead_id), /already being researched/);

  const r = await submit(again.session.id, { ...f, source_url: 'https://fresh.example.com/news', quote: 'New quote', verdict: 'match',
    verdict_reason: 'Even clearer', israel_connection: undefined, company: { ...f.company, israel_connection: 'none' } });
  assert.deepEqual([r.result, Number(r.lead_id), r.evidence_replaced], ['updated', Number(first.lead_id), true]);
  const lead = await one('select l.*, s.url from leads l join evidence_sources s on s.id = l.evidence_source_id where l.id = $1', [r.lead_id]);
  assert.deepEqual([lead.url, lead.evidence_quote, lead.verdict_reason, lead.trigger_live, lead.trigger_checked_at],
    ['https://fresh.example.com/news', 'New quote', 'Even clearer', null, null]);
  assert.deepEqual(lead.flags, ['possible_duplicate']);
  assert.equal((await session(again.session.id)).candidates_found, 1);

  // A finding about another company does not replace the evidence.
  await db.query(`update search_sessions set status = 'finished' where id = $1`, [again.session.id]);
  const third = await startSession(agent(owner), null, null, null, first.lead_id);
  const r2 = await submit(third.session.id, finding({ verdict: 'weak' }));
  assert.equal(r2.evidence_replaced, false);
  const after = await one('select l.flags, s.url from leads l join evidence_sources s on s.id = l.evidence_source_id where l.id = $1', [r.lead_id]);
  assert.deepEqual([after.url, after.flags], ['https://fresh.example.com/news', ['possible_duplicate', 'weak_evidence']]);

  // An excluded company is not researched again.
  await asOwner(() => one('select exclude_company(null, null, null, null, $1)', [first.company_id]));
  await db.query(`update search_sessions set status = 'finished' where id = $1`, [third.session.id]);
  await assert.rejects(startSession(agent(owner), null, null, null, first.lead_id), /exclusion list/);
});

// ---------------------------------------------------------------- exclusions

test('R-EXC-02..04: excluding by hand links a known company, reuses a matching entry, and refuses agents', async () => {
  await asOwner(async () => {
    const byName = await one('select * from exclude_company($1, $2, $3, $4)', ['Future Co', 'future-co.com', 'Competitor', 'They compete']);
    assert.deepEqual([byName.kind, byName.company_id, byName.domain, byName.name_key, byName.created_by], ['company', null, 'future-co.com', 'future', owner]);
    const same = await one('select * from exclude_company($1, $2)', ['Other Spelling', 'https://www.future-co.com']);
    assert.equal(same.id, byName.id);
    const co = await one(`insert into companies (name, industry, country, website) values ('Linked Co', 'Tech', 'Israel', 'https://linked.co') returning id`);
    const linked = await one('select * from exclude_company($1)', ['Linked Co']);
    assert.deepEqual([Number(linked.company_id), linked.domain], [Number(co.id), 'linked.co']);
    const byId = await one('select * from exclude_company(null, null, null, null, $1)', [co.id]);
    assert.equal(byId.id, linked.id);
    await assert.rejects(one('select exclude_company($1, $2)', ['Bad', 'not a site']), /not a web address/);
    await assert.rejects(one('select exclude_company($1)', ['']), /name is empty/);
    await assert.rejects(one('select exclude_company(null, null, null, null, 99999)'), /was not found/);
    const removed = await one('select * from remove_exclusion($1)', [byName.id]);
    assert.equal(removed.id, byName.id);
    await assert.rejects(one('select remove_exclusion($1)', [byName.id]), /was not found/);
    const shepha = await one(`select id from exclusions where kind = 'shepha' limit 1`);
    await assert.rejects(one('select remove_exclusion($1)', [shepha.id]), /Only an excluded company/);
  });
  await asAgent(async () => {
    await assert.rejects(one('select exclude_company($1)', ['Agent Co']), /Only a signed-in person/);
    await assert.rejects(one('select remove_exclusion(1)'), /Only a signed-in person/);
    await assert.rejects(one(`select replace_shepha_list('[{"name": "x"}]')`), /Only a signed-in person/);
  });
  await asRequest(db, null, async () => assert.rejects(one('select exclude_company($1)', ['Anon']), DENIED));
});

test('R-SHE-01/02: the SHEPHA list is replaced as a whole; a bad row names its number', async () => {
  await asOwner(async () => {
    const n = await one(`select replace_shepha_list($1::jsonb) as n`, [json([
      { name: 'S One', website: 'https://www.s-one.co.il/x', registry_number: '51-111111-1', note: 'member' }, { name: 'S Two' }])]);
    assert.equal(n.n, 2);
    const rows = await all(`select name, domain, registry_number, reason from exclusions where kind = 'shepha' order by id`);
    assert.deepEqual(rows, [{ name: 'S One', domain: 's-one.co.il', registry_number: '511111111', reason: 'member' },
      { name: 'S Two', domain: null, registry_number: null, reason: null }]);
    await assert.rejects(one(`select replace_shepha_list($1::jsonb)`, [json([{ name: 'ok' }, { name: '' }])]), /Row 2: name is empty/);
    await assert.rejects(one(`select replace_shepha_list('[]')`), /no rows/);
    assert.equal((await one(`select count(*)::int n from exclusions where kind = 'shepha'`)).n, 2);   // a refused file changes nothing
  });
});

// ---------------------------------------------------------------- watch lists

test('R-WL-01..03: importing a list de-duplicates by name key and domain; one bad row refuses the file', async () => {
  await asOwner(async () => {
    const r = (await one('select import_watch_list($1, $2, $3, $4::jsonb) as r', ['Expo 2026', 'https://expo.example.com', 'Exhibitors',
      json([{ name: 'Alpha Ltd', website: 'alpha.co.il', country: 'Israel', card_data: { Sector: 'tech_comms', Empty: '  ' } },
        { name: 'Alpha', website: 'other.com' }, { name: 'Beta', website: 'https://www.alpha.co.il' }, { name: 'Gamma' }])])).r;
    assert.deepEqual([r.added, r.skipped], [2, 2]);
    const entries = await all('select name, name_key, domain, card_data from watch_list_entries where watch_list_id = $1 order by id', [r.watch_list_id]);
    assert.deepEqual(entries.map((e) => [e.name, e.domain]), [['Alpha Ltd', 'alpha.co.il'], ['Gamma', null]]);
    assert.deepEqual(entries[0].card_data, { Sector: 'tech_comms' });
    const more = (await one('select add_watch_list_rows($1, $2::jsonb) as r', [r.watch_list_id, json([{ name: 'Gamma' }, { name: 'Delta' }])])).r;
    assert.deepEqual(more, { added: 1, skipped: 1 });
    await assert.rejects(one('select add_watch_list_rows($1, $2::jsonb)', [r.watch_list_id, json([{ name: 'Ok' }, { name: 'X', website: 'nope' }])]), /Row 2: website "nope"/);
    await assert.rejects(one('select add_watch_list_rows($1, $2::jsonb)', [9999, json([{ name: 'Ok' }])]), /was not found/);
    await assert.rejects(one('select import_watch_list($1, null, null, $2::jsonb)', ['', json([{ name: 'x' }])]), /name is empty/);
  });
  await asAgent(() => assert.rejects(one(`select import_watch_list('x', null, null, '[{"name": "x"}]')`), /Only a signed-in person/));
});

test('R-SES-05..09: a watch-list session checks listed companies in rotation and counts only those', async () => {
  const list = await asOwner(async () => (await one('select import_watch_list($1, null, null, $2::jsonb) as r', ['Rotation',
    json([{ name: 'Rot One', website: 'rot-one.com' }, { name: 'Rot Two', website: 'rot-two.com' }, { name: 'Rot Three' }, { name: 'Rot Excluded' }])])).r.watch_list_id);
  await asOwner(() => one('select exclude_company($1)', ['Rot Excluded']));
  const s = (await startSession(agent(owner), india, 10, list)).session.id;
  const next = (id, limit = null) => asAgent(() => all('select * from next_watch_list_entries($1, $2)', [id, limit]));
  const first = await next(s, 2);
  assert.deepEqual(first.map((e) => e.name), ['Rot One', 'Rot Two']);
  assert.equal((await next(s)).length, 3);
  const marked = await asAgent(async () => (await one('select mark_watch_list_checked($1, $2::bigint[]) as n', [s, first.map((e) => e.entry_id)])).n);
  assert.equal(marked, 2);
  assert.equal(await asAgent(async () => (await one('select mark_watch_list_checked($1, $2::bigint[]) as n', [s, [first[0].entry_id]])).n), 0);
  assert.deepEqual((await next(s)).map((e) => e.name), ['Rot Three', 'Rot Two', 'Rot One']);   // marking again moves it back
  const entry = await one('select checks from watch_list_entries where id = $1', [first[0].entry_id]);
  assert.equal(Number(entry.checks[String(india)].session_id), Number(s));
  await assert.rejects(asAgent(() => one('select mark_watch_list_checked($1, $2::bigint[])', [s, [999999]])), /not in this watch list/);
  await assert.rejects(asRequest(db, agent(colleague), () => all('select * from next_watch_list_entries($1)', [s])), /someone else/);

  // Only listed companies count; a listed website fills in.
  const unlisted = await submit(s, finding({ company_name: 'Not On List' }));
  assert.deepEqual([unlisted.result, unlisted.reason], ['skipped', 'not_listed']);
  const listed = await submit(s, finding({ company_name: 'Rot Two Ltd', website: 'https://rot-two.com' }));
  assert.equal(listed.result, 'created');
  const byName = await submit(s, finding({ company_name: 'Rot Three', website: null }));
  assert.equal(byName.result, 'created');
  const row = await session(s);
  assert.deepEqual([row.companies_checked, row.candidates_found, row.cards_created, row.filtered, row.skipped.length], [2, 3, 2, 1, 0]);

  // A session without a watch list cannot ask for entries; a list with only excluded companies fails the session.
  const plain = (await startSession(agent(owner), india)).session.id;
  await assert.rejects(next(plain), /does not use a watch list/);
  const onlyExcluded = await asOwner(async () => (await one('select import_watch_list($1, null, null, $2::jsonb) as r', ['Blocked',
    json([{ name: 'Rot Excluded' }])])).r.watch_list_id);
  const doomed = (await startSession(agent(owner), india, 10, onlyExcluded)).session.id;
  assert.deepEqual(await next(doomed), []);
  const failed = await session(doomed);
  assert.equal(failed.status, 'failed');
  assert.match(failed.error, /exclusion list/);
});

test('R-WL-08..13: chosen companies of a list go to review as the sender\'s leads; others are skipped with the reason', async () => {
  await db.query(`insert into companies (name, industry, country, website) values ('Has Lead', 'Tech', 'Israel', 'https://has-lead.com')`);
  const hasLead = await one(`select id from companies where name = 'Has Lead'`);
  const existing = await one(`insert into leads (company_id, origin, status, owner_id, target_country, need_type, business_need)
    values ($1, 'manual', 'open', $2, 'India', 'other', 'Running') returning id`, [hasLead.id, owner]);
  await asOwner(async () => {
    const list = (await one('select import_watch_list($1, null, null, $2::jsonb) as r', ['Send', json([
      { name: 'Send New', website: 'send-new.co.il', card_data: { Sector: 'tech_comms', 'Employees min': '1,200', Agent: 'JP1' } },
      { name: 'Has Lead', website: 'has-lead.com' },
      { name: 'No Website' },
      { name: 'Excluded Send', website: 'excluded-send.com' },
      { name: 'With Progress', website: 'progress.com', card_data: { 'Deal stage': 'meeting' } }])])).r.watch_list_id;
    await one('select exclude_company($1)', ['Excluded Send']);
    const ids = (await all('select id from watch_list_entries where watch_list_id = $1 order by id', [list])).map((e) => e.id);
    const r = (await one('select send_watch_list_entries_to_review($1, $2::bigint[], $3) as r', [list, ids, india])).r;
    assert.equal(r.created.length, 1);
    assert.deepEqual(r.existing.map((x) => Number(x.lead_id)), [Number(existing.id)]);
    assert.deepEqual(r.skipped.map((x) => x.name), ['No Website', 'Excluded Send', 'With Progress']);
    assert.match(r.skipped[0].reason, /needs a website/);
    assert.match(r.skipped[1].reason, /exclusion list/);
    assert.match(r.skipped[2].reason, /not built yet/);
    const lead = await one('select l.*, c.origin as company_origin, c.sector, c.employees_min from leads l join companies c on c.id = l.company_id where l.id = $1', [r.created[0].lead_id]);
    assert.deepEqual([lead.status, lead.owner_id, Number(lead.search_template_id), lead.target_country, lead.company_origin, lead.sector, lead.employees_min, lead.origin],
      ['needs_review', owner, japan, 'Japan', 'manual', 'tech_comms', 1200, 'research']);
    assert.match(lead.business_need, /Imported from the watch list "Send"/);
    assert.equal(lead.originator, 'staff:Owner');
    const entry = await one('select lead_id from watch_list_entries where id = $1', [ids[0]]);
    assert.equal(Number(entry.lead_id), Number(r.created[0].lead_id));
    assert.equal((await one(`select count(*)::int n from companies where name = 'No Website'`)).n, 0);
    await assert.rejects(one('select send_watch_list_entries_to_review($1, $2::bigint[])', [list, [999999]]), /not in this list/);
    await assert.rejects(one('select send_watch_list_entries_to_review($1, $2::bigint[])', [list, []]), /at least one/);
  });
  await asAgent(() => assert.rejects(one('select send_watch_list_entries_to_review(1, array[1]::bigint[])'), /Only a signed-in person/));
});

// ---------------------------------------------------------------- lead steps, review time, replies

test('R-FLOW-20..26: a lead\'s step set by hand, with a timeline note and the rules of each step', async () => {
  const company = await one(`insert into companies (name, industry, country) values ('Step Co', 'Tech', 'Israel') returning id`);
  const make = async (fields = {}) => (await one(`insert into leads (company_id, origin, status, owner_id, search_template_id, target_country, need_type, business_need)
    values ($1, 'manual', $2, $3, $4, 'India', 'other', 'Step') returning id`, [company.id, fields.status ?? 'needs_review', fields.owner ?? owner, fields.template ?? null])).id;
  await asOwner(async () => {
    const step = (id, s, note = null) => one('select * from set_lead_step($1, $2, $3)', [id, s, note]);
    const id = await make({ template: japan });
    const approved = await step(id, 'approved', 'Talked to them');
    assert.deepEqual([approved.status, approved.stage, approved.deal_model, approved.decided_by], ['open', 'approach', 'retainer', owner]);
    const quote = await step(id, 'quote');
    assert.equal(quote.stage, 'quote');
    const won = await step(id, 'won');
    assert.deepEqual([won.status, won.stage], ['won', 'quote']);
    assert.ok(won.closed_at);
    const back = await step(id, 'meeting');
    assert.deepEqual([back.status, back.stage, back.closed_at], ['open', 'meeting', null]);
    const review = await step(id, 'review');
    assert.deepEqual([review.status, review.decided_by, review.stage], ['needs_review', null, 'meeting']);
    const deferred = await step(id, 'deferred', 'Later');
    assert.deepEqual([deferred.status, deferred.defer_until.toISOString().slice(0, 10), deferred.decision_note], ['deferred', day(-90), 'Later']);
    const rejected = await step(id, 'rejected');
    assert.deepEqual([rejected.status, rejected.decision_reason, rejected.decision_note], ['rejected', 'other', 'Set by hand']);
    assert.equal((await one(`select count(*)::int n from exclusions where kind = 'company' and company_id = $1`, [company.id])).n, 1);
    const notes = await all(`select summary from activities where lead_id = $1 and summary like 'Step set by hand%' order by id`, [id]);
    assert.deepEqual(notes.map((n) => n.summary), ['Step set by hand: approved – Talked to them', 'Step set by hand: quote', 'Step set by hand: won',
      'Step set by hand: meeting', 'Step set by hand: review', 'Step set by hand: deferred – Later', 'Step set by hand: rejected']);

    const noOwner = await make({ status: 'manual_assignment', owner: null });
    await db.query('update leads set owner_id = null where id = $1', [noOwner]);
    await assert.rejects(step(noOwner, 'approved'), /Assign an owner/);
    assert.equal((await step(noOwner, 'review')).status, 'manual_assignment');
    await assert.rejects(step(noOwner, 'lost'), /The step must be/);
    await assert.rejects(step(999999, 'review'), /was not found/);
  });
  await asAgent(() => assert.rejects(one(`select set_lead_step(1, 'review')`), /Only a signed-in person/));
});

test('R-VIEW-02, R-FUP-06: review time starts once, for the owner; replies only on accepted leads', async () => {
  const company = await one(`insert into companies (name, industry, country) values ('Review Co', 'Tech', 'Israel') returning id`);
  const lead = await one(`insert into leads (company_id, origin, status, owner_id, target_country, need_type, business_need)
    values ($1, 'manual', 'needs_review', $2, 'India', 'other', 'Review') returning id`, [company.id, owner]);
  await asRequest(db, person(colleague), async () => {
    assert.equal((await one('select (open_lead_for_review($1)).opened_at', [lead.id])).opened_at, null);
  });
  await asOwner(async () => {
    const opened = (await one('select (open_lead_for_review($1)).opened_at', [lead.id])).opened_at;
    assert.ok(opened);
    assert.deepEqual((await one('select (open_lead_for_review($1)).opened_at', [lead.id])).opened_at, opened);
    await assert.rejects(one('select record_lead_reply($1)', [lead.id]), /only on an accepted lead/);
    await db.query(`update leads set status = 'open', stage = 'approach', deal_model = 'retainer' where id = $1`, [lead.id]);
    assert.ok((await one('select (record_lead_reply($1)).replied_at', [lead.id])).replied_at);
    await assert.rejects(one(`select record_lead_reply($1, now() + interval '1 day')`, [lead.id]), /future/);
    assert.equal((await one('select (record_lead_reply($1, null)).replied_at', [lead.id])).replied_at, null);
    await assert.rejects(one('select open_lead_for_review(999999)'), /was not found/);
  });
  await asAgent(async () => {
    await assert.rejects(one('select open_lead_for_review($1)', [lead.id]), /Only a signed-in person/);
    await assert.rejects(one('select record_lead_reply($1)', [lead.id]), /Only a signed-in person/);
  });
});

// ---------------------------------------------------------------- metrics and access

test('R-VIEW-03/04: research metrics per template', async () => {
  const rows = await asOwner(() => all('select * from research_metrics()'));
  const india1 = rows.find((r) => r.code === 'IN1');
  assert.ok(india1.sessions > 5);
  assert.ok(india1.leads_created > 5);
  assert.ok(india1.skip_reasons.below_minimum >= 2);
  assert.ok(india1.pending > 0);
  assert.ok(india1.filtered >= india1.skip_reasons.shepha_exclusion);
  assert.ok(rows.some((r) => r.code === 'JP1'));
  assert.equal(rows.at(-1).code === null || rows.every((r) => r.code !== null), true);
  await assert.rejects(asOwner(() => all(`select * from research_metrics('2026-12-10', '2026-12-01')`)), /start date/);
  await assert.rejects(asRequest(db, person(stranger), () => all('select * from research_metrics()')), /Only a listed person/);
  await asRequest(db, null, () => assert.rejects(all('select * from research_metrics()'), DENIED));
});

test('every research function is closed to signed-out callers and runs with an empty search path', async () => {
  const fns = await all(`
    select p.oid::regprocedure::text as sig, p.proconfig, has_function_privilege('anon', p.oid, 'execute') as anon,
           has_function_privilege('authenticated', p.oid, 'execute') as auth
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('save_search_template', 'set_search_template_status', 'start_search_session',
      'finish_search_session', 'record_skipped_company', 'submit_lead', 'exclude_company', 'remove_exclusion', 'replace_shepha_list',
      'import_watch_list', 'add_watch_list_rows', 'next_watch_list_entries', 'mark_watch_list_checked',
      'send_watch_list_entries_to_review', 'set_lead_step', 'open_lead_for_review', 'record_lead_reply', 'research_metrics')`);
  assert.equal(fns.length, 18);
  for (const f of fns) {
    assert.deepEqual([f.anon, f.auth], [false, true], f.sig);
    assert.ok(f.proconfig?.includes('search_path=""'), f.sig);
  }
});
