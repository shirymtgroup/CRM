// CRM core rules (docs/rule-inventory.md: R-DEAL adapted to leads, R-CO-31..34, R-MEET-06..07, contacts with a status,
// exclusions, company names and markets), exercised as a signed-in person.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';

let db;
let owner;
let company;
let otherCompany;
let source;

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const asOwner = (work) => asRequest(db, person(owner), work);
/** Inside asOwner: run as the database owner (row level security does not apply), then back to the signed-in person. */
const asOwnerOfDatabase = async (work) => {
  await db.exec('reset role');
  try {
    return await work();
  } finally {
    await db.exec('set role authenticated');
  }
};
/** A lead made by hand; `status` defaults to open. */
const manualLead = (fields = {}) => {
  const row = { company_id: company, origin: 'manual', target_country: 'India', need_type: 'other', business_need: 'Deal', status: 'open', ...fields };
  const columns = Object.keys(row);
  return one(`insert into leads (${columns.join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')}) returning *`, Object.values(row));
};

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  company = (await one(`insert into companies (name, industry) values ('Acme', 'Food') returning id`)).id;
  otherCompany = (await one(`insert into companies (name, industry) values ('Other', 'Tech') returning id`)).id;
  source = (await one(`insert into evidence_sources (url, kind) values ('https://example.com/crm', 'web') returning id`)).id;
});

test('a lead made by hand needs no evidence; a lead from research does', async () => {
  await asOwner(async () => {
    const lead = await manualLead({ status: 'needs_review' });
    assert.equal(lead.evidence_source_id, null);
    assert.equal(lead.owner_id, owner);
    await assert.rejects(manualLead({ origin: 'research' }), /leads_evidence/);
    const research = await manualLead({ origin: 'research', status: 'needs_review', evidence_source_id: source, evidence_date: '2026-12-01', evidence_quote: 'q' });
    assert.equal(research.origin, 'research');
    await assert.rejects(manualLead({ business_need: '' }), /leads_text_limits/);
    await assert.rejects(manualLead({ expected_value_usd: -1 }), /leads_numbers/);
  });
});

test('an accepted lead starts open at the first stage, with a deal model, and belongs to its creator', async () => {
  await asOwner(async () => {
    const lead = await manualLead();
    assert.equal(lead.stage, 'approach');
    assert.equal(lead.status, 'open');
    assert.equal(lead.deal_model, 'retainer');
    assert.equal(lead.owner_id, owner);
    assert.ok(lead.stage_changed_at);
    assert.ok(lead.last_activity_at);
    const waiting = await manualLead({ status: 'needs_review' });
    assert.deepEqual([waiting.stage, waiting.deal_model], [null, null]);
  });
});

test('a stage is one of three', async () => {
  await asOwner(async () => {
    for (const stage of ['approach', 'meeting', 'quote']) assert.equal((await manualLead({ stage })).stage, stage);
    for (const stage of ['research', 'outreach', 'call', 'proposal', 'contract', 'nonsense']) {
      await assert.rejects(manualLead({ stage }), /leads_stage_check/);
    }
    // An accepted lead always has a stage and a model: clearing them puts the defaults back.
    const lead = await manualLead({ stage: 'quote', deal_model: 'commission' });
    const cleared = await one(`update leads set stage = null, deal_model = null where id = $1 returning stage, deal_model`, [lead.id]);
    assert.deepEqual(cleared, { stage: 'approach', deal_model: 'retainer' });
  });
});

test('a stage change is timed and written to the timeline; other edits are not', async () => {
  await asOwner(async () => {
    const lead = await manualLead({ stage_changed_at: '2026-01-01' });
    await db.query(`update leads set business_need = 'Renamed' where id = $1`, [lead.id]);
    assert.equal(Number((await one(`select count(*) as n from activities where lead_id = $1`, [lead.id])).n), 0);
    const moved = await one(`update leads set stage = 'meeting' where id = $1 returning stage_changed_at > '2026-06-01' as timed`, [lead.id]);
    assert.equal(moved.timed, true);
    const note = await one(`select channel, direction, summary, user_id from activities where lead_id = $1`, [lead.id]);
    assert.deepEqual(note, { channel: 'note', direction: 'internal', summary: 'stage: approach → meeting', user_id: owner });
    await assert.rejects(db.query(`update leads set stage = 'proposal' where id = $1`, [lead.id]), /leads_stage_check/);
  });
});

test('closing sets the closed time; reopening clears everything about the closing', async () => {
  await asOwner(async () => {
    const lead = await manualLead({ stage: 'quote' });
    const lost = await one(`update leads set status = 'lost', close_reason = 'no_answer', close_note = 'n' where id = $1 returning closed_at`, [lead.id]);
    assert.ok(lost.closed_at);
    const open = await one(`update leads set status = 'open' where id = $1 returning closed_at, close_reason, close_note, stage`, [lead.id]);
    assert.deepEqual(open, { closed_at: null, close_reason: null, close_note: null, stage: 'quote' });
    await assert.rejects(db.query(`update leads set status = 'won', close_reason = 'other' where id = $1`, [lead.id]), /won lead has no close reason/);
    const won = await manualLead({ status: 'won' });
    assert.ok(won.closed_at);
    await assert.rejects(db.query(`update leads set close_note = $2 where id = $1`, [lead.id, 'x'.repeat(1001)]), /leads_text_limits/);
  });
});

test('an activity must match its company, and moves the lead clock forward only', async () => {
  await asOwner(async () => {
    const lead = await manualLead({ last_activity_at: '2026-06-01T00:00:00Z' });
    const contact = await one(`insert into contacts (company_id, full_name, department) values ($1, 'Elsewhere', 'sales') returning id`, [otherCompany]);
    const log = (extra, values) => db.query(`insert into activities (company_id, channel, direction, summary, occurred_at${extra}) values ($1, 'phone', 'outbound', 'call', $2${values})`, [company, '2026-07-01T00:00:00Z']);
    await assert.rejects(db.query(`insert into activities (company_id, lead_id, channel, direction, summary, occurred_at) values ($1, $2, 'phone', 'outbound', 'x', now())`, [otherCompany, lead.id]), /lead of an activity/);
    await assert.rejects(log(', contact_id', `, ${contact.id}`), /contact of an activity/);
    // R-DEAL-09: an activity needs a company.
    await assert.rejects(db.query(`insert into activities (channel, direction, summary, occurred_at) values ('note', 'internal', 'x', now())`), /company_id/);
    await log(', lead_id', `, ${lead.id}`);
    assert.equal((await one(`select last_activity_at = '2026-07-01T00:00:00Z' as moved from leads where id = $1`, [lead.id])).moved, true);
    await db.query(`insert into activities (company_id, lead_id, channel, direction, summary, occurred_at) values ($1, $2, 'phone', 'outbound', 'old call', '2026-01-01T00:00:00Z')`, [company, lead.id]);
    assert.equal((await one(`select last_activity_at = '2026-07-01T00:00:00Z' as kept from leads where id = $1`, [lead.id])).kept, true);
    // A lead still waiting for review gets its first activity time.
    const waiting = await manualLead({ status: 'needs_review' });
    await db.query(`insert into activities (company_id, lead_id, channel, direction, summary, occurred_at) values ($1, $2, 'note', 'internal', 'n', '2026-03-01T00:00:00Z')`, [company, waiting.id]);
    assert.equal((await one(`select last_activity_at = '2026-03-01T00:00:00Z' as set from leads where id = $1`, [waiting.id])).set, true);
  });
});

test('a contact is verified only with a source; the database sets who and when', async () => {
  await asOwner(async () => {
    await assert.rejects(db.query(`insert into contacts (company_id, full_name, department, verified) values ($1, 'No Source', 'sales', true)`, [company]), /only with a source/);
    const made = await one(
      `insert into contacts (company_id, full_name, department, verified, verified_source, verified_by, verified_at)
       values ($1, 'Noa', 'sales', true, 'LinkedIn', null, '2001-01-01') returning id, verified_by, verified_at > '2026-01-01' as recent`, [company]);
    assert.equal(made.verified_by, owner);
    assert.equal(made.recent, true);

    // Saving the form again is not a new role check.
    await db.query(`update contacts set verified_at = '2026-02-02T00:00:00Z' where id = $1`, [made.id]);
    const before = (await one(`select verified_at from contacts where id = $1`, [made.id])).verified_at;
    await db.query(`update contacts set job_title = 'CEO', verified = true, verified_source = 'LinkedIn' where id = $1`, [made.id]);
    assert.deepEqual((await one(`select verified_at from contacts where id = $1`, [made.id])).verified_at, before);

    // A changed source, or an explicit role check, is.
    await db.query(`update contacts set verified_source = 'Company site' where id = $1`, [made.id]);
    const changed = (await one(`select verified_at from contacts where id = $1`, [made.id])).verified_at;
    assert.notDeepEqual(changed, before);
    await db.query(`select pg_sleep(0.01)`);
    const checked = await one(`select (public.check_contact_role($1, 'Company site')).verified_at as at`, [made.id]);
    assert.ok(checked.at > changed);

    const cleared = await one(`update contacts set verified = false where id = $1 returning verified_source, verified_by, verified_at`, [made.id]);
    assert.deepEqual(cleared, { verified_source: null, verified_by: null, verified_at: null });
    await assert.rejects(db.query(`select public.check_contact_role(999999, 'x')`), /was not found/);
  });
});

test('an agent cannot confirm a role', async () => {
  const contact = await one(`insert into contacts (company_id, full_name, department) values ($1, 'Agent Target', 'sales') returning id`, [company]);
  await asRequest(db, agent(owner), async () => {
    await assert.rejects(db.query(`select public.check_contact_role($1, 'x')`, [contact.id]), /Only a signed-in person/);
  });
  await asRequest(db, null, async () => {
    await assert.rejects(db.query(`select public.check_contact_role($1, 'x')`, [contact.id]), /permission denied/);
  });
});

test('a suggested person is confirmed by a status change, needs a department, and only then can be written to', async () => {
  await asOwner(async () => {
    const lead = await manualLead();
    const suggested = await one(
      `insert into contacts (company_id, lead_id, full_name, job_title, status, source_id, source_quote)
       values ($1, $2, 'Suggested Sara', 'VP Sales', 'suggested', $3, 'Sara, VP Sales') returning id, department`, [company, lead.id, source]);
    assert.equal(suggested.department, null);
    await asOwnerOfDatabase(() => assert.rejects(db.query(`insert into drafts (kind, company_id, lead_id, contact_id, language, content) values ('first_approach', $1, $2, $3, 'en', 'Hi')`,
      [company, lead.id, suggested.id]), /only to a confirmed contact/));
    await assert.rejects(db.query(`update contacts set status = 'confirmed' where id = $1`, [suggested.id]), /contacts_department/);
    await db.query(`update contacts set status = 'confirmed', department = 'sales' where id = $1`, [suggested.id]);
    // A person writes drafts only through create_draft (outreach.test.mjs); the table's own rules are checked as the owner.
    await assert.rejects(db.query(`insert into drafts (kind, company_id, lead_id, contact_id, language, content) values ('first_approach', $1, $2, $3, 'en', 'Hi')`,
      [company, lead.id, suggested.id]), /row-level security/);
    await asOwnerOfDatabase(async () => {
      await db.query(`insert into drafts (kind, company_id, lead_id, contact_id, language, content, created_by) values ('first_approach', $1, $2, $3, 'en', 'Hi', $4)`,
        [company, lead.id, suggested.id, owner]);
      // One first approach per person (R-OUT-05), also for a write that skips create_draft.
      await assert.rejects(db.query(`insert into drafts (kind, company_id, contact_id, language, content, created_by) values ('first_approach', $1, $2, 'en', 'Again', $3)`,
        [company, suggested.id, owner]), /drafts_one_first_approach/);
    });

    const dismissed = await one(
      `insert into contacts (company_id, full_name, job_title, status, source_id, source_quote, dismiss_reason)
       values ($1, 'Gone', 'CTO', 'dismissed', $2, 'q', 'wrong_or_outdated') returning id`, [company, source]);
    await assert.rejects(db.query(`update contacts set status = 'suggested' where id = $1`, [dismissed.id]), /Only a suggested contact can be confirmed or dismissed/);
    await asOwnerOfDatabase(async () => {
      const draft = await one(`insert into drafts (kind, company_id, language, content, created_by) values ('approach_followup', $1, 'en', 'x', $2) returning id`, [company, owner]);
      await assert.rejects(db.query(`update drafts set contact_id = $1 where id = $2`, [dismissed.id, draft.id]), /only to a confirmed contact/);
    });
    const logged = await one(`select detail from audit_log where entity = 'contacts' and entity_id = $1 and action = 'update' order by id desc limit 1`, [String(suggested.id)]);
    assert.match(logged.detail, /status: suggested -> confirmed/);
  });
});

test('other names and markets live on the company; the name keys follow by themselves', async () => {
  await asOwner(async () => {
    const made = await one(`insert into companies (name, industry, other_names) values ('Beta Foods Ltd.', 'Food', '{"בטא בע\\"מ","Beta Foods"}') returning id, other_names, name_keys`);
    // "Beta Foods" has the company name's own key, so it is not kept as another name (R-CO-16).
    assert.deepEqual(made.other_names, ['בטא בע"מ']);
    assert.deepEqual(made.name_keys, ['beta foods', 'בטא']);
    const renamed = await one(`update companies set name = 'Gamma', other_names = other_names || '{"Beta Foods"}' where id = $1 returning name_keys`, [made.id]);
    assert.deepEqual(renamed.name_keys, ['gamma', 'בטא', 'beta foods']);
    const found = await one(`select count(*)::int as n from companies where name_keys @> array['בטא']`);
    assert.equal(found.n, 1);
    await db.query(`update companies set markets = '{"india": {"status": "distributor", "fit": "fit", "note": "n", "source_url": "https://x.example", "checked_at": "2026-12-01"}}' where id = $1`, [made.id]);
    await assert.rejects(db.query(`update companies set markets = '{"brazil": {"status": "unknown", "fit": "unknown"}}' where id = $1`, [made.id]), /companies_markets/);
    await assert.rejects(db.query(`update companies set markets = '{"india": {"status": "big", "fit": "fit"}}' where id = $1`, [made.id]), /companies_markets/);
    await assert.rejects(db.query(`update companies set markets = '[]' where id = $1`, [made.id]), /companies_markets/);
  });
});

test('R-CO-16: other names are stored trimmed, without blanks or repeats by name key', async () => {
  await asOwner(async () => {
    const made = await one(`insert into companies (name, industry, other_names) values ('Delta Ltd', 'Food', $1) returning id, other_names, name_keys`,
      [['  Delta Group ', '', '   ', 'Ltd.', 'DeltaCo', 'deltaco', 'Delta-Tech Ltd', 'Δέλτα', 'DELTACO', 'Delta Co.']]);
    assert.deepEqual(made.other_names, ['DeltaCo', 'Delta-Tech Ltd', 'Δέλτα']);
    assert.deepEqual(made.name_keys, ['delta', 'deltaco', 'delta tech', 'δέλτα']);
    const changed = await one(`update companies set other_names = '{"Δέλτα","δέλτα",null,"Epsilon"}' where id = $1 returning other_names`, [made.id]);
    assert.deepEqual(changed.other_names, ['Δέλτα', 'Epsilon']);
  });
});

test('skipped companies and watch-list checks keep their allowed shapes', async () => {
  const template = (await one(`insert into search_templates (code, name) values ('CR1', 'Crm') returning id`)).id;
  const version = (await one(`insert into search_template_versions (search_template_id, version, target_countries, need_types, accept_rule,
       false_positives, proposed_service, change_note) values ($1, 1, '[]', '[]', 'r', '[]', 's', 'n') returning id`, [template])).id;
  const session = (await one(`insert into search_sessions (search_template_id, search_template_version_id, batch_size) values ($1, $2, 10) returning id`, [template, version])).id;
  await db.query(`update search_sessions set skipped = '[{"company_name": "A", "reason": "duplicate", "website": null}]' where id = $1`, [session]);
  await assert.rejects(db.query(`update search_sessions set skipped = '[{"company_name": "A", "reason": "bored"}]' where id = $1`, [session]), /search_sessions_skipped/);
  await assert.rejects(db.query(`update search_sessions set skipped = '[{"reason": "stale"}]' where id = $1`, [session]), /search_sessions_skipped/);
  const list = (await one(`insert into watch_lists (name) values ('L') returning id`)).id;
  await db.query(`insert into watch_list_entries (watch_list_id, name, name_key, checks) values ($1, 'E', 'e', $2)`, [list, { [template]: { at: '2026-12-01', session_id: session } }]);
  await assert.rejects(db.query(`insert into watch_list_entries (watch_list_id, name, name_key, checks) values ($1, 'F', 'f', '{"x": {"at": "2026-12-01"}}')`, [list]), /watch_list_entries_checks/);
  await assert.rejects(db.query(`insert into watch_list_entries (watch_list_id, name, name_key, checks) values ($1, 'G', 'g', '{"1": {}}')`, [list]), /watch_list_entries_checks/);
});

test('one exclusion list: a company once, an address once, each kind with its own fields', async () => {
  await asOwner(async () => {
    // Every kind is written through its gate (exclude_company, replace_shepha_list, add_do_not_contact); a person
    // cannot write the list directly (migration 14).
    for (const row of [`('company', 'Acme', 'acme', null)`, `('shepha', 'Shepha Client', 'shepha client', null)`, `('phone', null, null, '972500000000')`]) {
      await assert.rejects(db.query(`insert into exclusions (kind, name, name_key, value) values ${row}`), /row-level security/);
    }
    const entry = await one(`select created_by from exclude_company('Acme', null, 'competitor', 'r', $1)`, [company]);
    assert.equal(entry.created_by, owner);
  });
  await assert.rejects(db.query(`insert into exclusions (kind, name, name_key, company_id) values ('company', 'Acme again', 'acme', $1)`, [company]), /exclusions_one_per_company/);
  await db.query(`insert into exclusions (kind, name, name_key, registry_number) values ('shepha', 'Shepha Client', 'shepha client', '51-123')`);
  await db.query(`insert into exclusions (kind, value, reason) values ('phone', '972500000000', 'asked')`);
  await assert.rejects(db.query(`insert into exclusions (kind, value) values ('phone', '972500000000')`), /exclusions_kind_value_key/);
  await assert.rejects(db.query(`insert into exclusions (kind, name, name_key) values ('email', 'x', 'x')`), /exclusions_shape/);
  await assert.rejects(db.query(`insert into exclusions (kind, value) values ('company', 'acme.example')`), /exclusions_shape/);
  await assert.rejects(db.query(`insert into exclusions (kind, value) values ('fax', '1')`), /exclusions_kind_check/);
});

test('a task belongs to a listed person and may point at a lead', async () => {
  await asOwner(async () => {
    const lead = await manualLead();
    const task = await one(`insert into tasks (company_id, lead_id, description, assignee_id) values ($1, $2, '  Call  ', $3) returning description, lead_id`, [company, lead.id, owner]);
    assert.deepEqual(task, { description: 'Call', lead_id: lead.id });
    await assert.rejects(db.query(`insert into tasks (description) values ('Nobody')`), /assignee_id/);
    await assert.rejects(db.query(`insert into tasks (description, assignee_id) values ('Stranger', '00000000-0000-0000-0000-00000000dead')`), /foreign key/);
  });
});

test('a meeting lead must match the company; its status moves only between scheduled and cancelled', async () => {
  let lead;
  await asOwner(async () => {
    lead = await manualLead();
    // A person writes meetings only through the meeting gates (migration 14); the rules below hold for every writer.
    await assert.rejects(db.query(`insert into meetings (company_id, lead_id, title, scheduled_at) values ($1, $2, 'M', now())`, [company, lead.id]), /row-level security/);
  });
  await assert.rejects(db.query(`insert into meetings (company_id, lead_id, title, scheduled_at) values ($1, $2, 'M', now())`, [otherCompany, lead.id]), /must belong to the meeting's company/);
  const meeting = await one(`insert into meetings (company_id, lead_id, title, scheduled_at) values ($1, $2, 'M', now()) returning id`, [company, lead.id]);
  await db.query(`update meetings set title = 'Moved' where id = $1`, [meeting.id]);
  await db.query(`update meetings set status = 'cancelled' where id = $1`, [meeting.id]);
  await db.query(`update meetings set status = 'scheduled' where id = $1`, [meeting.id]);
  await assert.rejects(db.query(`update meetings set status = 'done', summary = 's' where id = $1`, [meeting.id]), /completed with its summary/);
  await asOwner(async () => {
    assert.equal((await db.query(`update meetings set title = 'Direct' where id = $1`, [meeting.id])).affectedRows, 0);
    await db.query(`select public.complete_meeting($1, 's')`, [meeting.id]);
  });
  await assert.rejects(db.query(`update meetings set title = 'Again' where id = $1`, [meeting.id]), /cannot be changed/);
  await assert.rejects(db.query(`update meetings set status = 'scheduled' where id = $1`, [meeting.id]), /cannot be changed/);
});

test('R-MEET-08/09: completing a meeting stores the summary, creates its tasks, writes the timeline and may move the stage', async () => {
  const colleague = (await one(`select id from profiles where email = 'owner@example.com'`)).id;
  await asOwner(async () => {
    const lead = await manualLead({ business_need: 'Meeting lead' });
    const contact = await one(`insert into contacts (company_id, full_name, department) values ($1, 'Met Person', 'sales') returning id`, [company]);
    // Written as the database owner (a person schedules through schedule_meeting, which also moves the stage).
    const meeting = await asOwnerOfDatabase(() => one(`insert into meetings (company_id, lead_id, contact_id, title, scheduled_at) values ($1, $2, $3, 'Intro call', now()) returning id`,
      [company, lead.id, contact.id]));
    const complete = (summary, extra = {}) => db.query(
      `select * from public.complete_meeting($1, $2, $3, $4, $5)`,
      [meeting.id, summary, extra.decisions ?? null, JSON.stringify(extra.tasks ?? []), extra.stage ?? null]);

    await assert.rejects(complete('  '), /summary is required/);
    await assert.rejects(complete('x'.repeat(10001)), /at most 10,000/);
    await assert.rejects(complete('ok', { decisions: 'x'.repeat(5001) }), /at most 5,000/);
    await assert.rejects(db.query(`select public.complete_meeting($1, 'ok', null, '{"a": 1}')`, [meeting.id]), /must be a list/);
    await assert.rejects(complete('ok', { tasks: [{ assignee_id: colleague }] }), /needs a description/);
    await assert.rejects(complete('ok', { tasks: [{ description: 'x'.repeat(501), assignee_id: colleague }] }), /at most 500/);
    await assert.rejects(complete('ok', { tasks: [{ description: 'Send', assignee_id: 'Dana' }] }), /listed person/);
    await assert.rejects(complete('ok', { tasks: [{ description: 'Send', assignee_id: '00000000-0000-0000-0000-00000000dead' }] }), /listed person/);
    await assert.rejects(complete('ok', { tasks: [{ description: 'Send', assignee_id: colleague, due_date: 'soon' }] }), /YYYY-MM-DD/);
    await assert.rejects(complete('ok', { tasks: [{ description: 'Send', assignee_id: colleague, is_client_commitment: 'yes' }] }), /true or false/);
    await assert.rejects(complete('ok', { stage: 'proposal' }), /approach, meeting or quote/);
    await assert.rejects(db.query(`select public.complete_meeting(999999, 'ok')`), /was not found/);
    assert.equal((await one(`select status from meetings where id = $1`, [meeting.id])).status, 'scheduled');

    const done = await one(`select status, summary, decisions from public.complete_meeting($1, $2, $3, $4, 'quote')`, [meeting.id, ' Went well ', 'Pilot in May',
      JSON.stringify([
        { description: ' Send the deck ', assignee_id: colleague, due_date: '2027-01-15', is_client_commitment: true },
        { description: 'Call back', assignee_id: colleague },
      ])]);
    assert.deepEqual(done, { status: 'done', summary: 'Went well', decisions: 'Pilot in May' });
    const tasks = (await db.query(`select company_id, meeting_id, lead_id, description, assignee_id, due_date::text as due, is_client_commitment, done
      from tasks where meeting_id = $1 order by id`, [meeting.id])).rows;
    assert.deepEqual(tasks, [
      { company_id: company, meeting_id: meeting.id, lead_id: lead.id, description: 'Send the deck', assignee_id: colleague, due: '2027-01-15', is_client_commitment: true, done: false },
      { company_id: company, meeting_id: meeting.id, lead_id: lead.id, description: 'Call back', assignee_id: colleague, due: null, is_client_commitment: false, done: false },
    ]);
    const notes = (await db.query(`select channel, direction, summary, contact_id, user_id from activities where lead_id = $1 order by id`, [lead.id])).rows;
    assert.deepEqual(notes, [
      { channel: 'meeting', direction: 'internal', summary: 'Intro call: Went well', contact_id: contact.id, user_id: owner },
      { channel: 'note', direction: 'internal', summary: 'stage: approach → quote', contact_id: null, user_id: owner },
    ]);
    assert.equal((await one(`select stage from leads where id = $1`, [lead.id])).stage, 'quote');
    await assert.rejects(complete('again'), /Only a scheduled meeting/);

    // A cancelled meeting cannot be completed; a stage needs a linked open lead.
    const cancelled = await asOwnerOfDatabase(() => one(`insert into meetings (company_id, title, scheduled_at, status) values ($1, 'Off', now(), 'cancelled') returning id`, [company]));
    await assert.rejects(db.query(`select public.complete_meeting($1, 'ok')`, [cancelled.id]), /Only a scheduled meeting/);
    const unlinked = await asOwnerOfDatabase(() => one(`insert into meetings (company_id, title, scheduled_at) values ($1, 'No lead', now()) returning id`, [company]));
    await assert.rejects(db.query(`select public.complete_meeting($1, 'ok', null, '[]', 'quote')`, [unlinked.id]), /needs a lead/);
    const waiting = await manualLead({ status: 'needs_review' });
    const early = await asOwnerOfDatabase(() => one(`insert into meetings (company_id, lead_id, title, scheduled_at) values ($1, $2, 'Early', now()) returning id`, [company, waiting.id]));
    await assert.rejects(db.query(`select public.complete_meeting($1, 'ok', null, '[]', 'meeting')`, [early.id]), /Only an open lead/);
    // Without a stage, a lead in any status is fine; the same stage writes no note.
    await db.query(`select public.complete_meeting($1, 'ok')`, [early.id]);
    const same = await asOwnerOfDatabase(() => one(`insert into meetings (company_id, lead_id, title, scheduled_at) values ($1, $2, 'Same', now()) returning id`, [company, lead.id]));
    await db.query(`select public.complete_meeting($1, 'ok', null, '[]', 'quote')`, [same.id]);
    assert.equal(Number((await one(`select count(*) as n from activities where lead_id = $1 and channel = 'note'`, [lead.id])).n), 1);
    // A meeting without a company is completed without a timeline note.
    const loose = await asOwnerOfDatabase(() => one(`insert into meetings (title, scheduled_at) values ('Coffee', now()) returning id`));
    assert.equal((await one(`select status from public.complete_meeting($1, 'nice')`, [loose.id])).status, 'done');
  });
  const meeting = await one(`insert into meetings (company_id, title, scheduled_at) values ($1, 'Agent', now()) returning id`, [company]);
  await asRequest(db, agent(owner), async () => {
    await assert.rejects(db.query(`select public.complete_meeting($1, 'ok')`, [meeting.id]), /Only a signed-in person/);
  });
  await asRequest(db, null, async () => {
    await assert.rejects(db.query(`select public.complete_meeting($1, 'ok')`, [meeting.id]), /permission denied/);
  });
});

test('R-EXC-04: an exclusion made by name or domain is linked when its company arrives or is renamed', async () => {
  // A person writes the list only through the gates (migration 14); these entries are written as the database owner, in
  // the person's request, so the link trigger is tested on its own.
  const entryOf = async (sql) => {
    await db.exec('reset role');
    try { return (await one(sql)).id; } finally { await db.exec('set role authenticated'); }
  };
  const linkOf = async (id) => (await one(`select company_id from exclusions where id = $1`, [id])).company_id;
  await asOwner(async () => {
    const byName = await entryOf(`insert into exclusions (kind, name, name_key) values ('company', 'Zeta Ltd', 'zeta') returning id`);
    const byDomain = await entryOf(`insert into exclusions (kind, name, name_key, domain) values ('company', 'Eta Brand', 'eta brand', 'Eta.example') returning id`);
    const shepha = await entryOf(`insert into exclusions (kind, name, name_key) values ('shepha', 'Zeta', 'zeta') returning id`);

    const zeta = (await one(`insert into companies (name, industry) values ('Zeta Inc.', 'Food') returning id`)).id;
    assert.equal(await linkOf(byName), zeta);
    assert.equal(await linkOf(shepha), null);
    // The company already has its entry: a second entry by the same name stays unlinked.
    const second = await entryOf(`insert into exclusions (kind, name, name_key) values ('company', 'Zeta again', 'zeta') returning id`);
    await db.query(`update companies set other_names = '{"Zeta Foods"}' where id = $1`, [zeta]);
    assert.equal(await linkOf(second), null);

    const eta = (await one(`insert into companies (name, industry, website) values ('Eta Industries', 'Food', 'https://WWW.eta.example/about') returning id`)).id;
    assert.equal(await linkOf(byDomain), eta);

    // By another name added later, or a rename.
    const theta = await entryOf(`insert into exclusions (kind, name, name_key) values ('company', 'Theta', 'theta') returning id`);
    const iota = await entryOf(`insert into exclusions (kind, name, name_key) values ('company', 'Iota', 'iota') returning id`);
    const one1 = (await one(`insert into companies (name, industry) values ('Kappa', 'Food') returning id`)).id;
    const one2 = (await one(`insert into companies (name, industry) values ('Lambda', 'Food') returning id`)).id;
    assert.equal(await linkOf(theta), null);
    await db.query(`update companies set other_names = '{"Theta Group"}' where id = $1`, [one1]);
    assert.equal(await linkOf(theta), one1);
    await db.query(`update companies set name = 'Iota' where id = $1`, [one2]);
    assert.equal(await linkOf(iota), one2);
  });

  // An agent cannot update exclusions, but the company it adds (through submit_lead, which runs as the database owner
  // with the agent's token) is linked all the same, and the link is audited as its.
  const entry = (await one(`insert into exclusions (kind, name, name_key) values ('company', 'Mu Ltd', 'mu') returning id`)).id;
  const added = await asRequest(db, agent(owner), async () => {
    await assert.rejects(db.query(`update exclusions set reason = 'x' where id = $1`, [entry]).then((r) => { if (r.affectedRows === 0) throw new Error('no rows'); }), /no rows|permission denied|row-level security/);
    await assert.rejects(db.query(`insert into companies (name, industry, origin) values ('Mu', 'Food', 'research')`), /row-level security/);
    await db.exec('reset role');
    try {
      return (await one(`insert into companies (name, industry, origin) values ('Mu', 'Food', 'research') returning id`)).id;
    } finally {
      await db.exec('set role authenticated');
    }
  });
  assert.equal(await linkOf(entry), added);
  const logged = await one(`select actor_id, via_agent, detail from audit_log where entity = 'exclusions' and entity_id = $1 and action = 'update'`, [String(entry)]);
  assert.deepEqual(logged, { actor_id: owner, via_agent: true, detail: 'company_id' });
});
