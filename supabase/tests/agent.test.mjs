// Agent limits (migration 20261209000013; docs/REWRITE_PLAN.md section 6, docs/AGENT_ACCESS.md): every "may" row of
// the plan works for a person's agent through the functions the MCP server calls, and every "may not" row is refused
// by the database. Also check_company, suggest_contact, add_note and create_task in detail.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';

let db;
let owner;
let colleague;
let template;     // IN1, India, owned by owner, freshness 183 days
let company;      // Acme Water, acme-water.co.il, Israel
let lead;         // an open lead of Acme Water, owned by owner
let review;       // a needs_review lead of Acme Water
let contact;      // a confirmed contact of Acme Water, role checked today
let draft;        // a pending first approach to that contact
let shepha;       // a SHEPHA row: Hidden Defence, hidden-defence.co.il
let dnc;          // a do-not-contact e-mail
let excluded;     // an exclusion row of kind company

const OPT_OUT_EN = 'If you would prefer not to hear from us, reply "remove" and we will not contact you again.';
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const asAgent = (work) => asRequest(db, agent(owner), work);
const asOwner = (work) => asRequest(db, person(owner), work);
const json = (value) => JSON.stringify(value);
const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** Refused with this errcode, the message matching `message`. */
async function refused(promise, code, message) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.code, code, `${error.message} (${error.code})`);
    if (message) assert.match(error.message, message);
    return true;
  });
}
const denied = (promise) => assert.rejects(promise, /row-level security|permission denied/);
const check = (name, website = null, registry = null, country = null) =>
  one('select check_company($1, $2, $3, $4) as r', [name, website, registry, country]).then((row) => row.r);
const suggest = (payload) => one('select * from suggest_contact($1::jsonb)', [json(payload)]);

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  colleague = await addMember(db, 'colleague@example.com', 'Colleague');
  await db.query(`insert into offerings (code, line, name_en, name_he, status, sort) values ('IL-1', 'IL', 'One', 'אחת', 'ready', 1)`);
  template = (await asOwner(() => one('select * from save_search_template(null, $1::jsonb, $2::jsonb, null)', [
    json({ code: 'IN1', name: 'India', owner_id: owner, status: 'active' }),
    json({ target_countries: ['India'], need_types: ['market_entry_distribution'], accept_rule: 'A clear move into India',
      proposed_service: 'Distributor search', service_codes: ['IL-1'] })]))).id;
  // Fixtures as the database owner (no policies apply).
  company = (await one(`insert into companies (name, industry, country, website, registry_number) values
    ('Acme Water Ltd', 'Water', 'Israel', 'https://www.acme-water.co.il/about', '51-234567-8') returning id`)).id;
  lead = (await one(`insert into leads (company_id, origin, target_country, need_type, business_need, status, stage, owner_id)
    values ($1, 'manual', 'India', 'other', 'Distributor', 'open', 'approach', $2) returning id`, [company, owner])).id;
  review = (await one(`insert into leads (company_id, origin, target_country, need_type, business_need, status, owner_id)
    values ($1, 'manual', 'Japan', 'other', 'Japan office', 'needs_review', $2) returning id`, [company, owner])).id;
  contact = (await one(`insert into contacts (company_id, full_name, department, status, preferred_language, email, verified, verified_source, verified_at)
    values ($1, 'Dana Levi', 'sales', 'confirmed', 'en', 'dana@acme-water.co.il', true, 'https://linkedin.com/in/dana', now()) returning id`, [company])).id;
  await db.query(`insert into activities (company_id, channel, direction, summary, occurred_at) values ($1, 'phone', 'outbound', 'Called the office', now() - interval '2 days')`, [company]);
  draft = (await asOwner(() => one('select * from create_draft($1::jsonb)', [json({ kind: 'first_approach', lead_id: lead, contact_id: contact,
    channel: 'email', subject: 'Hello', content: `Dear Dana\n\n${OPT_OUT_EN}` })]))).id;
  shepha = (await one(`insert into exclusions (kind, name, name_key, domain, registry_number) values
    ('shepha', 'Hidden Defence', 'hidden defence', 'hidden-defence.co.il', '520000001') returning id`)).id;
  excluded = (await one(`insert into exclusions (kind, name, name_key, domain, category, reason) values
    ('company', 'Gone Foods', 'gone foods', 'gone-foods.co.il', 'Client request', 'Asked not to be contacted') returning id`)).id;
  dnc = (await asOwner(() => one(`select * from add_do_not_contact('email', 'blocked@blocked.example', 'asked')`))).id;
});

// ---------------------------------------------------------------- may: read the whole CRM, but not SHEPHA's list

test('an agent reads the whole CRM, contact details included, but no SHEPHA row; a person reads them', async () => {
  await asAgent(async () => {
    assert.equal((await one('select email from contacts where id = $1', [contact])).email, 'dana@acme-water.co.il');
    for (const table of ['companies', 'leads', 'activities', 'drafts', 'search_templates', 'settings', 'profiles']) {
      await all(`select * from ${table} limit 1`);
    }
    assert.ok((await all(`select id from leads`)).length >= 2);
    const kinds = (await all(`select kind from exclusions`)).map((r) => r.kind);
    assert.ok(kinds.includes('company') && kinds.includes('email'));
    assert.equal(kinds.includes('shepha'), false);
    assert.equal((await all(`select * from exclusions where id = $1`, [shepha])).length, 0);
    assert.equal((await all(`select * from exclusions where name ilike '%hidden%' or domain = 'hidden-defence.co.il'`)).length, 0);
  });
  await asOwner(async () => assert.equal((await all(`select * from exclusions where id = $1`, [shepha])).length, 1));
});

// ---------------------------------------------------------------- check_company

test('check_company: in the CRM by domain, registry or name, with leads and the last activity', async () => {
  await asAgent(async () => {
    const byDomain = await check('Something Else', 'acme-water.co.il');
    assert.deepEqual([byDomain.in_crm.company_id, byDomain.in_crm.matched_by, byDomain.in_crm.name], [company, 'domain', 'Acme Water Ltd']);
    assert.deepEqual(byDomain.in_crm.leads.map((l) => [l.id, l.status, l.stage]).sort(), [[lead, 'open', 'approach'], [review, 'needs_review', null]].sort());
    assert.equal(byDomain.in_crm.last_activity.channel, 'phone');
    assert.equal(byDomain.in_crm.last_activity.summary, 'Called the office');
    assert.deepEqual([byDomain.excluded, byDomain.exclusion_category, byDomain.on_shepha_list, byDomain.recently_checked], [false, null, false, []]);
    assert.equal((await check('X', null, '512345678')).in_crm.matched_by, 'registry');
    assert.equal((await check('Acme Water')).in_crm.matched_by, 'name');
    assert.equal((await check('Acme Water', null, null, 'Japan')).in_crm, null);
    assert.equal((await check('Unknown Robotics', 'unknown-robotics.co.il')).in_crm, null);
  });
});

test('check_company: excluded with its category; on SHEPHA\'s list as yes or no only', async () => {
  await asAgent(async () => {
    const gone = await check('Gone Foods Ltd');
    assert.deepEqual([gone.excluded, gone.exclusion_category, gone.in_crm], [true, 'Client request', null]);
    for (const answer of [await check('Hidden Defence'), await check('Other Name', 'https://hidden-defence.co.il'), await check('Other', null, '520000001')]) {
      assert.equal(answer.on_shepha_list, true);
      const text = JSON.stringify(answer);
      assert.ok(!/hidden|520000001/i.test(text), text);
      assert.deepEqual(Object.keys(answer).sort(), ['excluded', 'exclusion_category', 'in_crm', 'on_shepha_list', 'recently_checked']);
    }
    assert.equal((await check('Hidden Defence')).excluded, false);
  });
});

test('check_company: recently skipped or checked, within the template\'s freshness', async () => {
  const started = await asAgent(async () => (await one('select start_search_session($1, 10) as r', [template])).r);
  const session = started.session.id;
  await asAgent(() => one(`select record_skipped_company($1, 'Old Pipes Ltd', 'stale', 'https://oldpipes.co.il', null, null)`, [session]));
  const list = (await one(`insert into watch_lists (name) values ('Expo') returning id`)).id;
  await db.query(`insert into watch_list_entries (watch_list_id, name, name_key, domain, checks) values ($1, 'Listed Valves', 'listed valves', 'valves.co.il',
    jsonb_build_object($2::text, jsonb_build_object('at', now() - interval '3 days', 'session_id', $3::bigint)))`, [list, template, session]);
  await db.query(`insert into watch_list_entries (watch_list_id, name, name_key, checks) values ($1, 'Ancient Valves', 'ancient valves',
    jsonb_build_object($2::text, jsonb_build_object('at', now() - interval '400 days', 'session_id', $3::bigint)))`, [list, template, session]);
  await asAgent(async () => {
    const byName = await check('OLD PIPES');
    assert.deepEqual(byName.recently_checked.map((r) => [r.session_id, r.template_code, r.reason]), [[session, 'IN1', 'stale']]);
    assert.equal((await check('Other', 'www.oldpipes.co.il')).recently_checked.length, 1);
    assert.deepEqual((await check('Valves', 'valves.co.il')).recently_checked.map((r) => r.reason), ['checked_from_watch_list']);
    assert.deepEqual((await check('Ancient Valves')).recently_checked, []);
  });
  // Older than the template's freshness: not recent any more.
  await db.query(`update search_sessions set created_at = now() - interval '200 days' where id = $1`, [session]);
  await asAgent(async () => assert.deepEqual((await check('Old Pipes')).recently_checked, []));
});

test('check_company: needs a name; members only', async () => {
  await asAgent(() => refused(check('  '), '22023', /name is required/));
  await asRequest(db, null, () => assert.rejects(check('Acme'), /permission denied/));
  const stranger = { sub: '00000000-0000-0000-0000-0000000000ff', role: 'authenticated', client_id: 'x' };
  await asRequest(db, stranger, () => refused(check('Acme'), '42501', /listed person or their agent/));
});

// ---------------------------------------------------------------- may: log a search session, create a lead

test('an agent logs a session, its findings and skipped companies; the lead waits in review, marked', async () => {
  const result = await asAgent(async () => {
    const s = (await one('select start_search_session($1, 10) as r', [template])).r.session.id;
    const submitted = (await one('select submit_lead($1, $2::jsonb) as r', [s, json({
      company_name: 'Negev Robotics Ltd', website: 'https://www.negev-robotics.co.il', source_url: 'https://news.example.com/negev',
      source_title: 'Looks for distributors', source_kind: 'web', published_on: day(10), quote: 'We are looking for a distributor in India',
      target_country: 'India', need_type: 'market_entry_distribution', relationship_role: 'client', business_need: 'Find a distributor in India',
      verdict: 'match', verdict_reason: 'A clear search', trigger_kind: 'distributor_search', subsector_fit: 'priority',
      company: { israel_connection: 'hq_israel', hq_country: 'Israel', export_proof: 'proven' },
      facts: ['israel_connection', 'hq_country', 'export_proof'].map((field) => ({ field, value: 'cited', source_url: 'https://negev-robotics.co.il/about' })),
    })])).r;
    await one(`select record_skipped_company($1, 'Skipped Co', 'no_export')`, [s]);
    await one(`select finish_search_session($1, 'finished', 'One lead')`, [s]);
    return submitted;
  });
  assert.equal(result.result, 'created');
  const made = await one('select status, via_agent, decided_by from leads where id = $1', [result.lead_id]);
  assert.deepEqual(made, { status: 'needs_review', via_agent: true, decided_by: null });
  assert.deepEqual(await one(`select actor_id, via_agent from audit_log where entity = 'leads' and entity_id = $1 and action = 'insert'`, [String(result.lead_id)]),
    { actor_id: owner, via_agent: true });
});

// ---------------------------------------------------------------- may: suggest a contact

test('suggest_contact: a suggested contact with its source and quote, marked; e-mail and phone kept only when the quote shows them', async () => {
  const made = await asAgent(() => suggest({ company_id: company, lead_id: lead, full_name: 'Noa Cohen', job_title: 'VP Sales',
    source_url: 'https://Acme-Water.co.il/team/#noa', quote: 'Noa Cohen, VP Sales, noa@acme-water.co.il, +972-3-555-1234',
    email: 'noa@acme-water.co.il', phone: '03 555 1234', linkedin_url: 'http://il.linkedin.com/in/noacohen' }));
  assert.deepEqual([made.status, made.via_agent, made.verified, made.lead_id, made.email, made.linkedin_url, made.department],
    ['suggested', true, false, lead, 'noa@acme-water.co.il', 'https://il.linkedin.com/in/noacohen', null]);
  assert.equal(made.phone, null, '03 555 1234 is not the digits the quote shows (972 3 555 1234)');
  assert.equal((await one('select url, kind from evidence_sources where id = $1', [made.source_id])).url, 'https://acme-water.co.il/team');
  assert.deepEqual(await one(`select actor_id, via_agent from audit_log where entity = 'contacts' and entity_id = $1 and action = 'insert'`, [String(made.id)]),
    { actor_id: owner, via_agent: true });

  const quiet = await asAgent(() => suggest({ company_id: company, full_name: 'Avi Ben', job_title: 'CTO', source_url: 'https://acme-water.co.il/team',
    quote: 'Avi Ben, CTO, +972 3 555 9999', email: 'avi@gmail.com', phone: '+972 3 555 9999', linkedin_url: 'https://linkedin.com/company/acme' }));
  assert.deepEqual([quiet.email, quiet.linkedin_url, quiet.phone, quiet.source_id], [null, null, '+972 3 555 9999', made.source_id]);
});

test('suggest_contact refuses a person the company has, a do-not-contact address, a wrong lead and bad payloads', async () => {
  const base = { company_id: company, full_name: 'New Person', job_title: 'CEO', source_url: 'https://acme-water.co.il/about', quote: 'New Person, CEO' };
  await asAgent(async () => {
    await refused(suggest({ ...base, full_name: 'DANA LEVI Ltd' }), '23505', /Dana Levi is already a contact of this company/);
    await refused(suggest({ ...base, full_name: 'Someone', quote: 'Someone, dana@acme-water.co.il', email: 'Dana@acme-water.co.il' }), '23505', /already a contact/);
    await refused(suggest({ ...base, email: 'blocked@blocked.example' }), '23514', /do-not-contact/);
    await refused(suggest({ ...base, lead_id: 999999 }), '23514', /not a lead of this company/);
    await refused(suggest({ ...base, company_id: 999999 }), 'P0002', /was not found/);
    await refused(suggest({ ...base, status: 'confirmed' }), '22023', /unknown field/);
    await refused(suggest({ ...base, source_url: 'ftp://x' }), '22023', /source_url/);
    const { job_title: _jobTitle, ...noTitle } = base;
    await refused(suggest(noTitle), '22023', /job_title/);
  });
  await asRequest(db, null, () => assert.rejects(suggest(base), /permission denied/));
});

// ---------------------------------------------------------------- may: write a draft

test('an agent writes a draft into the approval queue, pending and marked', async () => {
  const other = (await one(`insert into contacts (company_id, full_name, department, status, preferred_language, email, verified, verified_source, verified_at)
    values ($1, 'Yael Tal', 'growth', 'confirmed', 'en', 'yael@acme-water.co.il', true, 'https://linkedin.com/in/yael', now()) returning id`, [company])).id;
  const made = await asAgent(() => one('select * from create_draft($1::jsonb)', [json({ kind: 'first_approach', lead_id: lead, contact_id: other,
    channel: 'email', subject: 'Hello', content: 'Dear Yael' })]));
  assert.deepEqual([made.status, made.via_agent, made.created_by], ['pending', true, owner]);
});

// ---------------------------------------------------------------- may: a note, a task, a stage change proposed as a task

test('add_note: an internal note as the person, marked; it moves the lead\'s last activity', async () => {
  const note = await asAgent(() => one(`select * from add_note($1, '  Checked their Japan page.  ', $2, $3)`, [company, lead, contact]));
  assert.deepEqual([note.channel, note.direction, note.user_id, note.via_agent, note.summary], ['note', 'internal', owner, true, 'Checked their Japan page.']);
  assert.equal((await one('select last_activity_at from leads where id = $1', [lead])).last_activity_at.getTime(), note.occurred_at.getTime());
  const elsewhere = (await one(`insert into companies (name, industry) values ('Elsewhere', 'Food') returning id`)).id;
  await asAgent(async () => {
    await refused(db.query(`select add_note($1, 'x', $2)`, [elsewhere, lead]), '23514', /same company/);
    await refused(db.query(`select add_note($1, '')`, [company]), '22023', /1 to 5000/);
    await refused(db.query(`select add_note($1, $2)`, [company, 'x'.repeat(5001)]), '22023', /1 to 5000/);
    await refused(db.query(`select add_note(999999, 'x')`), 'P0002');
  });
});

test('create_task: for a listed person (default the person), never done or a client commitment, marked', async () => {
  const proposal = await asAgent(() => one(`select * from create_task('Move lead to the meeting stage: they asked for a call', null, $1, null, $2)`, [day(-3), lead]));
  assert.deepEqual([proposal.assignee_id, proposal.company_id, proposal.lead_id, proposal.done, proposal.is_client_commitment, proposal.via_agent],
    [owner, company, lead, false, false, true]);
  assert.equal((await asAgent(() => one(`select * from create_task('Call them', $1)`, [colleague]))).assignee_id, colleague);
  const elsewhere = (await one(`insert into companies (name, industry) values ('Elsewhere Two', 'Food') returning id`)).id;
  await asAgent(async () => {
    await refused(db.query(`select create_task('x', '00000000-0000-0000-0000-0000000000ff')`), 'P0002', /not on the YMT list/);
    await refused(db.query(`select create_task('x', null, null, $1, $2)`, [elsewhere, lead]), '23514', /same company|task's company/);
    await refused(db.query(`select create_task('  ')`), '22023');
    await refused(db.query(`select create_task('x', null, null, null, 999999)`), 'P0002');
  });
});

// ---------------------------------------------------------------- may not (plan section 6), each refused

test('may not: accept, reject or defer a lead; move its stage or step; close or reopen it; assign it', async () => {
  await asAgent(async () => {
    for (const [sql, params] of [
      [`select decide_lead($1, 'accept')`, [review]],
      [`select decide_lead($1, 'reject', 'not_relevant')`, [review]],
      [`select decide_lead($1, 'defer', null, 'later', $2::date)`, [review, day(-30)]],
      [`select set_lead_step($1, 'meeting')`, [lead]],
      [`select close_lead($1, 'won')`, [lead]],
      [`select close_lead($1, 'lost', 'no_budget')`, [lead]],
      [`select reopen_lead($1)`, [lead]],
      [`select assign_lead($1, $2)`, [review, colleague]],
      [`select open_lead_for_review($1)`, [review]],
    ]) await refused(db.query(sql, params), '42501', /Only a signed-in person/);
    for (const sql of [`update leads set status = 'open' where id = $1`, `update leads set status = 'rejected' where id = $1`,
      `update leads set defer_until = current_date + 30 where id = $1`, `update leads set stage = 'meeting' where id = $1`,
      `update leads set status = 'won', closed_at = now() where id = $1`, `update companies set is_client = true where id = $1`]) {
      assert.equal((await db.query(sql, [sql.includes('companies') ? company : review])).affectedRows, 0, sql);
    }
  });
  assert.deepEqual(await one('select status, stage from leads where id = $1', [review]), { status: 'needs_review', stage: null });
});

test('may not: approve a draft, reject it, mark it sent or log a sent message', async () => {
  await asAgent(async () => {
    for (const sql of ['select approve_draft($1)', `select reject_draft($1, 'no')`, 'select mark_draft_sent($1)', 'select approve_and_mark_draft_sent($1)']) {
      await refused(db.query(sql, [draft]), '42501', /Only a signed-in person/);
    }
    await refused(db.query('select log_sent_message($1)', [contact]), '42501');
    assert.equal((await db.query(`update drafts set status = 'approved' where id = $1`, [draft])).affectedRows, 0);
  });
  assert.equal((await one('select status from drafts where id = $1', [draft])).status, 'pending');
});

test('may not: change settings, people, outreach rules or search templates', async () => {
  await asAgent(async () => {
    await refused(db.query(`select save_outreach_settings('{"max_followups": 1}')`), '42501');
    await refused(db.query(`select save_message_template('approach_followup', 'en', 'n', null, 'b')`), '42501');
    await refused(db.query('select * from save_search_template($1, $2::jsonb, null, null)', [template, json({ name: 'Renamed' })]), '42501', /Only a signed-in person/);
    await refused(db.query(`select set_search_template_status($1, 'paused')`, [template]), '42501', /Only a signed-in person/);
    await refused(db.query(`select opt_out_contact($1, 'asked')`, [contact]), '42501');
    await refused(db.query(`select check_contact_role($1, 'x')`, [contact]), '42501');
    for (const sql of [`update settings set value = 'x'`, `update profiles set display_name = 'x'`, `update search_templates set status = 'paused'`,
      `update search_template_versions set accept_rule = 'x'`, `update message_templates set body = 'x'`, `update contacts set status = 'confirmed', department = 'sales'`]) {
      assert.equal((await db.query(sql)).affectedRows, 0, sql);
    }
    await denied(db.query(`insert into settings (key, value) values ('a', 'b')`));
    await denied(db.query(`insert into profiles (email, display_name) values ('friend@example.com', 'Friend')`));
    await denied(db.query(`insert into search_templates (code, name) values ('AG1', 'Agent')`));
  });
  assert.equal((await one('select status from search_templates where id = $1', [template])).status, 'active');
});

test('may: save a new version of a search template and change its owner, marked as the agent\'s', async () => {
  const other = (await asOwner(() => one('select * from save_search_template(null, $1::jsonb, $2::jsonb, null)', [
    json({ code: 'IN2', name: 'India two', owner_id: owner, status: 'active' }),
    json({ target_countries: ['India'], need_types: ['market_entry_distribution'], accept_rule: 'A clear move into India',
      proposed_service: 'Distributor search', service_codes: ['IL-1'], search_terms: ['India distributor'], employees_min: 20 })]))).id;
  const saved = await asAgent(() => one('select * from agent_save_search_template($1, $2::jsonb, $3, $4)',
    [other, json({ instructions: 'Methods: company-announcements' }), 'Methods line', colleague]));
  assert.equal(saved.owner_id, colleague);
  const versions = await all('select version, instructions, search_terms, employees_min, accept_rule, change_note from search_template_versions where search_template_id = $1 order by version', [other]);
  assert.equal(versions.length, 2);
  // The fields not named stay as they were; the named one changes.
  assert.deepEqual(versions[1], { version: 2, instructions: 'Methods: company-announcements', search_terms: ['India distributor'],
    employees_min: 20, accept_rule: 'A clear move into India', change_note: 'Methods line' });
  // Owner alone, no new version.
  await asAgent(() => db.query('select agent_save_search_template($1, null, null, $2)', [other, owner]));
  assert.equal((await one('select owner_id from search_templates where id = $1', [other])).owner_id, owner);
  assert.equal((await one('select count(*)::int as n from search_template_versions where search_template_id = $1', [other])).n, 2);
  await asAgent(async () => {
    await refused(db.query('select agent_save_search_template($1, $2::jsonb, null, null)', [other, json({ instructions: 'x' })]), '22023', /change note/);
    await refused(db.query('select agent_save_search_template($1, $2::jsonb, $3, null)', [other, json({ status: 'paused' }), 'Pause']), '22023', /status/);
    await refused(db.query('select agent_save_search_template($1, null, null, null)', [other]), '22023', /Give the criteria/);
    await refused(db.query('select agent_save_search_template($1, null, null, $2)', [other, '00000000-0000-0000-0000-000000000001']), '22023', /listed person/);
  });
});

test('may not: delete anything, remove a do-not-contact or excluded entry, or change the exclusion lists', async () => {
  await asAgent(async () => {
    for (const table of ['companies', 'contacts', 'leads', 'drafts', 'exclusions', 'tasks', 'activities', 'meetings', 'search_templates',
      'search_template_versions', 'search_sessions', 'evidence_sources', 'evidence_facts', 'profiles', 'settings', 'watch_lists', 'watch_list_entries',
      'offerings', 'message_templates', 'audit_log']) {
      const result = await db.query(`delete from ${table}`).catch((error) => error);
      assert.ok(result instanceof Error ? /permission denied/.test(result.message) : result.affectedRows === 0, table);
    }
    await refused(db.query('select remove_do_not_contact($1)', [dnc]), '42501');
    await refused(db.query('select remove_exclusion($1)', [excluded]), '42501', /Only a signed-in person/);
    await refused(db.query(`select exclude_company('Agent Co')`), '42501', /Only a signed-in person/);
    await refused(db.query(`select replace_shepha_list('[{"name": "x"}]')`), '42501', /Only a signed-in person/);
    assert.equal((await db.query(`update exclusions set reason = 'x'`)).affectedRows, 0);
  });
  assert.equal(Number((await one('select count(*) as n from exclusions')).n), 3);
});

test('may not: write findings, people, notes or tasks directly, past the gates', async () => {
  const source = (await one(`insert into evidence_sources (url, kind) values ('https://example.com/direct', 'web') returning id`)).id;
  await asAgent(async () => {
    await denied(db.query(`insert into companies (name, industry, origin) values ('Direct Co', 'Tech', 'research')`));
    await denied(db.query(`insert into evidence_sources (url, kind) values ('https://example.com/new', 'web')`));
    await denied(db.query(`insert into evidence_facts (company_id, field, value, source_id) values ($1, 'employees', '10', $2)`, [company, source]));
    await denied(db.query(`insert into leads (company_id, origin, relationship_role, target_country, need_type, business_need, evidence_source_id,
      evidence_date, evidence_quote, status) values ($1, 'research', 'client', 'India', 'sourcing', 'need', $2, current_date, 'q', 'needs_review')`, [company, source]));
    await denied(db.query(`insert into contacts (company_id, full_name, status, source_id, source_quote) values ($1, 'Direct', 'suggested', $2, 'q')`, [company, source]));
    await denied(db.query(`insert into activities (company_id, channel, direction, summary, occurred_at, user_id) values ($1, 'note', 'internal', 'n', now(), $2)`, [company, owner]));
    await denied(db.query(`insert into activities (company_id, channel, direction, summary, occurred_at) values ($1, 'email', 'outbound', 'sent it', now())`, [company]));
    await denied(db.query(`insert into tasks (description, assignee_id) values ('t', $1)`, [owner]));
    await denied(db.query(`insert into tasks (description, assignee_id, done) values ('t', $1, true)`, [owner]));
    await denied(db.query(`insert into drafts (kind, company_id, language, content) values ('first_approach', $1, 'en', 'Hi')`, [company]));
    await denied(db.query(`insert into exclusions (kind, name, name_key) values ('company', 'E', 'e')`));
    await denied(db.query(`insert into meetings (company_id, title, scheduled_at) values ($1, 'M', now())`, [company]));
  });
});

test('a signed-out request reaches none of the new functions', async () => {
  await asRequest(db, null, async () => {
    for (const sql of [`select check_company('x')`, `select suggest_contact('{}')`, `select add_note(1, 'x')`, `select create_task('x')`]) {
      await assert.rejects(db.query(sql), /permission denied/, sql);
    }
  });
});
