// Outreach gates (migration 20261209000011; docs/rule-inventory.md R-OUT, R-LEG, R-FUP, R-DNC, R-ORS, R-SET, R-VIEW-05/06):
// drafts are written, approved, rejected and marked sent only through functions; every rule refuses with a clear message.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, addMember, asRequest, person, agent } from './helpers.mjs';
import { followupState } from '../../packages/domain/src/leadFlow.ts';

let db;
let owner;
let colleague;
let israel;
let germany;
let n = 0;

const DAY = 86400000;
const OPT_OUT_EN = 'If you would prefer not to hear from us, reply "remove" and we will not contact you again.';
const OPT_OUT_HE = 'אם אינכם מעוניינים לקבל מאיתנו פניות נוספות, השיבו "הסר" ולא נפנה אליכם שוב.';

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const asOwner = (work) => asRequest(db, person(owner), work);
const asAgent = (work) => asRequest(db, agent(owner), work);
const asColleague = (work) => asRequest(db, person(colleague), work);
const signedOut = (work) => asRequest(db, null, work);
const json = (value) => JSON.stringify(value);
/** A statement as the database owner (fixtures, moving times back), also from inside a request; the request is restored after. */
async function asDatabase(sql, params = []) {
  const { rows: [state] } = await db.query("select current_user as role, current_setting('request.jwt.claims', true) as claims");
  if (state.role !== 'authenticated' && state.role !== 'anon') return (await db.query(sql, params)).rows[0];
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claims', '', false)");
  try {
    return (await db.query(sql, params)).rows[0];
  } finally {
    await db.query("select set_config('request.jwt.claims', $1, false)", [state.claims ?? '']);
    await db.exec(`set role ${state.role}`);
  }
}

/** Refused with this errcode, the message matching `message`, and (for 23514) the first blocker code in DETAIL. */
async function refused(promise, code, message, blocker) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.code, code, `${error.message} (${error.code})`);
    if (message) assert.match(error.message, message);
    if (blocker) assert.equal(String(error.detail).split(',')[0], blocker, error.detail);
    return true;
  });
}

/** A confirmed contact whose role was checked today, at `company`, written as the database owner. */
async function newContact(company, fields = {}) {
  n += 1;
  const row = {
    company_id: company, full_name: `Person ${n}`, department: 'sales', status: 'confirmed', preferred_language: 'en',
    email: `p${n}@acme${n}.example`, phone: `+972 50 000 ${String(n).padStart(4, '0')}`, linkedin_url: `https://www.linkedin.com/in/p${n}/`,
    verified: true, verified_source: 'https://linkedin.com/in/x', verified_at: new Date().toISOString(), ...fields,
  };
  const columns = Object.keys(row);
  return asDatabase(`insert into contacts (${columns.join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')}) returning *`, Object.values(row));
}
async function newCompany(country, fields = {}) {
  n += 1;
  return (await asDatabase(`insert into companies (name, industry, country, israel_connection) values ($1, 'Food', $2, $3) returning id`,
    [`Company ${n}`, country, fields.israel_connection ?? null])).id;
}
async function newLead(company, fields = {}) {
  return (await asDatabase(`insert into leads (company_id, origin, target_country, need_type, business_need, status, owner_id)
    values ($1, 'manual', 'India', 'other', 'Deal', $2, $3) returning id`, [company, fields.status ?? 'open', fields.owner ?? owner])).id;
}
const draftFor = (payload) => one('select * from create_draft($1::jsonb)', [json(payload)]);
const approach = (lead, contact, fields = {}) =>
  draftFor({ kind: 'first_approach', lead_id: lead, contact_id: contact, channel: 'email', subject: 'Hello', content: 'Dear Dana,\nA short note.', ...fields });
/** A first approach that was approved and sent `daysAgo` days ago (the send time moved back as the database owner). */
async function sentApproach(lead, contact, fields = {}, daysAgo = 8) {
  const draft = await asOwner(async () => {
    const made = await approach(lead, contact, fields);
    await one('select * from approve_draft($1)', [made.id]);
    return one('select * from mark_draft_sent($1)', [made.id]);
  });
  await db.query(`update drafts set sent_at = now() - make_interval(days => $2), reviewed_at = now() - make_interval(days => $2) where id = $1`, [draft.id, daysAgo]);
  return draft;
}

before(async () => {
  db = await createDatabase();
  owner = await addMember(db, 'owner@example.com', 'Owner');
  colleague = await addMember(db, 'colleague@example.com', 'Colleague');
  israel = await newCompany('Israel');
  germany = await newCompany('Germany');
});

test('R-SET-02: the default outreach settings are there', async () => {
  const settings = await asOwner(() => one('select outreach_settings() as s'));
  assert.deepEqual(settings.s, {
    company_name: 'YMT Group', stale_days: 14, max_followups: 3, followup_after_days: 7, cleared_countries: ['Israel'],
    opt_out_he: OPT_OUT_HE, opt_out_en: OPT_OUT_EN,
  });
});

test('R-DNC-02: addresses are stored as the old normalizeSuppression stored them', async () => {
  const cases = [
    ['email', '  Dana@Acme.Example ', 'dana@acme.example'],
    ['domain', 'https://www.Acme.co.il/about?x=1', 'acme.co.il'],
    ['domain', 'acme.example', 'acme.example'],
    ['phone', '+972 (50) 123-4567', '972501234567'],
    ['phone', '00972501234567', '972501234567'],
    ['linkedin', 'https://IL.LinkedIn.com/in/Dana/?trk=x#top', 'https://linkedin.com/in/dana'],
    ['linkedin', 'https://www.linkedin.com/in/dana/', 'https://linkedin.com/in/dana'],
  ];
  for (const [kind, value, stored] of cases) {
    assert.equal((await one('select private.normalize_do_not_contact($1, $2) as v', [kind, value])).v, stored, `${kind} ${value}`);
  }
  for (const [kind, value, message] of [['email', 'not-an-email', /valid email/], ['domain', 'localhost', /domain such as/],
    ['phone', '12-34', /phone number/], ['linkedin', 'linkedin.com/in/x', /LinkedIn profile URL/], ['fax', '1', /kind must be/]]) {
    await refused(db.query('select private.normalize_do_not_contact($1, $2)', [kind, value]), '22023', message);
  }
});

test('R-OUT-01..11: a first approach by e-mail to Israel gets the mark and the opt-out, and keeps what was written', async () => {
  const lead = await newLead(israel);
  const contact = await newContact(israel);
  const draft = await asOwner(() => approach(lead, contact.id));
  assert.equal(draft.status, 'pending');
  assert.equal(draft.subject, 'פרסומת: Hello');
  assert.equal(draft.content, `Dear Dana,\nA short note.\n\n${OPT_OUT_EN}`);
  assert.equal(draft.original_content, draft.content);
  assert.deepEqual([draft.recipient_email, draft.recipient_phone, draft.recipient_linkedin], [contact.email, null, null]);
  assert.deepEqual([draft.company_id, draft.lead_id, draft.language, draft.created_by, draft.via_agent], [israel, lead, 'en', owner, false]);
  const logged = await one(`select actor_id, via_agent from audit_log where entity = 'drafts' and entity_id = $1 and action = 'insert'`, [String(draft.id)]);
  assert.deepEqual(logged, { actor_id: owner, via_agent: false });

  // WhatsApp to Israel: the mark opens the text; the language follows the contact; a sentence already there is not doubled.
  const other = await newContact(israel, { preferred_language: 'he', whatsapp_consent: true });
  const whatsapp = await asOwner(() => draftFor({ kind: 'first_approach', lead_id: lead, contact_id: other.id, channel: 'whatsapp',
    content: `שלום\n\n${OPT_OUT_HE}` }));
  assert.equal(whatsapp.content, `פרסומת\nשלום\n\n${OPT_OUT_HE}`);
  assert.deepEqual([whatsapp.language, whatsapp.subject, whatsapp.recipient_phone, whatsapp.recipient_email], ['he', null, other.phone, null]);
});

test('R-OUT-02..06, R-LEG-01..10: every recipient rule refuses a first approach, with its own message', async () => {
  const lead = await newLead(israel);
  const ok = await newContact(israel);
  const cases = [
    [{ status: 'needs_review' }, null, 'lead_not_open', /only for an open/],
    [null, { status: 'suggested', department: null }, 'contact_not_confirmed', /confirmed contact/],
    [null, { opted_out_at: new Date().toISOString() }, 'opted_out', /asked not to be contacted/],
    [null, { verified: false, verified_source: null, verified_at: null }, 'role_unchecked', /current role/],
    [null, { verified_at: new Date(Date.now() - 31 * DAY).toISOString() }, 'role_unchecked', /last 30 days/],
    [null, { email: null }, 'no_email', /no email address/],
  ];
  for (const [leadFields, contactFields, blocker, message] of cases) {
    const l = leadFields ? await newLead(israel, leadFields) : lead;
    const c = await newContact(israel, contactFields ?? {});
    await asOwner(() => refused(approach(l, c.id), '23514', message, blocker));
  }
  // Not this lead's company.
  const elsewhere = await newContact(germany);
  await asOwner(() => refused(approach(lead, elsewhere.id), '23514', /does not work at/, 'other_company'));
  // Country (R-LEG-04/05): the contact's own, else the company's; "unknown" counts as nothing; hq_israel means Israel.
  await asOwner(async () => refused(approach(await newLead(germany), (await newContact(germany)).id), '23514', /not cleared/, 'country_not_cleared'));
  const nowhere = await newCompany('unknown');
  await asOwner(async () => refused(approach(await newLead(nowhere), (await newContact(nowhere)).id), '23514', /country first/, 'no_country'));
  const unknown = await newCompany('unknown', { israel_connection: 'hq_israel' });
  const viaConnection = await asOwner(async () => approach(await newLead(unknown), (await newContact(unknown)).id));
  assert.equal(viaConnection.subject, 'פרסומת: Hello');
  const abroad = await newContact(israel, { country: 'Germany' });
  await asOwner(() => refused(approach(lead, abroad.id), '23514', /not cleared/, 'country_not_cleared'));
  // Routes per channel (R-LEG-09/10).
  for (const [fields, channel, blocker] of [[{ linkedin_url: null }, 'linkedin', 'no_linkedin'], [{ phone: null }, 'whatsapp', 'no_phone'],
    [{ phone: '050-1234567', whatsapp_consent: true }, 'whatsapp', 'phone_format'], [{ phone: '+1 23', whatsapp_consent: true }, 'whatsapp', 'phone_format'],
    [{ whatsapp_consent: false }, 'whatsapp', 'no_whatsapp_consent']]) {
    const c = await newContact(israel, fields);
    await asOwner(() => refused(approach(lead, c.id, { channel, subject: undefined }), '23514', null, blocker));
  }
  // The allowed path for the same lead.
  assert.equal((await asOwner(() => approach(lead, ok.id))).status, 'pending');
});

test('R-LEG-02: the do-not-contact list is checked by e-mail, domain, phone and LinkedIn, against the contact as it is now', async () => {
  const lead = await newLead(israel);
  const byEmail = await newContact(israel);
  const byDomain = await newContact(israel);
  const byPhone = await newContact(israel, { whatsapp_consent: true });
  const byLinkedin = await newContact(israel);
  await asOwner(async () => {
    await one('select add_do_not_contact($1, $2, $3)', ['email', byEmail.email.toUpperCase(), 'asked']);
    await one('select add_do_not_contact($1, $2)', ['domain', `https://www.${byDomain.email.split('@')[1]}/`]);
    await one('select add_do_not_contact($1, $2)', ['phone', byPhone.phone.replace('+', '00')]);
    await one('select add_do_not_contact($1, $2)', ['linkedin', byLinkedin.linkedin_url.replace('www.', 'il.')]);
    await refused(one('select add_do_not_contact($1, $2)', ['email', byEmail.email]), '23505', /Already on the do-not-contact list/);
    for (const [contact, channel] of [[byEmail, 'email'], [byDomain, 'email'], [byPhone, 'whatsapp'], [byLinkedin, 'linkedin']]) {
      await refused(approach(lead, contact.id, channel === 'email' ? {} : { channel, subject: undefined }), '23514', /do-not-contact/, 'suppressed');
    }
    // A listed phone blocks an e-mail too: the contact's current details are checked, not only the channel's.
    await refused(approach(lead, byPhone.id), '23514', /do-not-contact/, 'suppressed');
  });
});

test('R-OUT-05: one first approach per person, unless the earlier one was rejected; the payload is checked', async () => {
  const lead = await newLead(israel);
  const contact = await newContact(israel);
  await asOwner(async () => {
    const first = await approach(lead, contact.id);
    await refused(approach(lead, contact.id), '23514', /already waiting in the approval queue/, 'approach_waiting');
    await one('select * from reject_draft($1, $2)', [first.id, 'Wrong tone']);
    const second = await approach(lead, contact.id);
    await one('select * from approve_draft($1)', [second.id]);
    await one('select * from mark_draft_sent($1)', [second.id]);
    await refused(approach(lead, contact.id), '23514', /already sent. Write a follow-up/, 'approach_sent');

    const fresh = await newContact(israel);
    await refused(approach(lead, fresh.id, { extra: 1 }), '22023', /unknown field\(s\): extra/);
    await refused(approach(lead, fresh.id, { subject: undefined }), '22023', /needs a subject/);
    await refused(approach(lead, fresh.id, { channel: 'linkedin' }), '22023', /Only an e-mail has a subject/);
    await refused(approach(lead, fresh.id, { content: '  ' }), '22023', /content is empty/);
    await refused(approach(lead, fresh.id, { content: 'x'.repeat(19990) }), '22023', /too long/);
    await refused(approach(lead, fresh.id, { kind: 'meeting_followup' }), '22023', /kind must be one of/);
    await refused(approach(999999, fresh.id), 'P0002', /Lead 999999/);
    await refused(approach(lead, 999999), 'P0002', /Contact 999999/);
  });
});

test('an agent drafts for its own person only, always pending and marked; it never approves, rejects or sends', async () => {
  const lead = await newLead(israel);
  const contact = await newContact(israel);
  const draft = await asAgent(() => approach(lead, contact.id));
  assert.deepEqual([draft.status, draft.created_by, draft.via_agent], ['pending', owner, true]);
  const logged = await one(`select actor_id, via_agent from audit_log where entity = 'drafts' and entity_id = $1 and action = 'insert'`, [String(draft.id)]);
  assert.deepEqual(logged, { actor_id: owner, via_agent: true });
  const edited = await asAgent(() => one('select * from update_draft($1, null, $2)', [draft.id, `Changed\n\n${OPT_OUT_EN}`]));
  assert.equal(edited.content, `Changed\n\n${OPT_OUT_EN}`);

  const colleaguesLead = await newLead(israel, { owner: colleague });
  await asAgent(async () => refused(approach(colleaguesLead, (await newContact(israel)).id), '42501', /own person's leads/));
  await asAgent(async () => {
    for (const sql of ['select approve_draft($1)', `select reject_draft($1, 'no')`, 'select mark_draft_sent($1)', 'select approve_and_mark_draft_sent($1)']) {
      await refused(db.query(sql, [draft.id]), '42501', /Only a signed-in person/);
    }
    await refused(db.query(`select opt_out_contact($1, 'asked')`, [contact.id]), '42501');
    await refused(db.query('select log_sent_message($1)', [contact.id]), '42501');
    await refused(db.query(`select save_outreach_settings('{"max_followups": 1}')`), '42501');
    await refused(db.query(`select save_message_template('approach_followup', 'en', 'n', null, 'b')`), '42501');
    // Adding to the do-not-contact list only makes outreach safer, so the agent may; removing it may not.
    const entry = await one(`select (add_do_not_contact('email', 'agent-added@example.com', 'bounced')).id`);
    await refused(db.query('select remove_do_not_contact($1)', [entry.id]), '42501');
  });
  // An agent edits only its own person's drafts.
  const theirs = await asColleague(async () => approach(colleaguesLead, (await newContact(israel)).id));
  await asAgent(() => refused(db.query(`select update_draft($1, null, 'x')`, [theirs.id]), '42501', /own person's drafts/));
});

test('nobody writes drafts or address exclusions directly; signed-out callers reach no function', async () => {
  const lead = await newLead(israel);
  const contact = await newContact(israel);
  const draft = await asOwner(() => approach(lead, contact.id));
  for (const as of [asOwner, asAgent]) {
    await as(async () => {
      await assert.rejects(db.query(`insert into drafts (kind, company_id, lead_id, contact_id, language, content, created_by)
        values ('first_approach', $1, $2, $3, 'en', 'Hi', $4)`, [israel, lead, contact.id, owner]), /row-level security/);
      assert.equal((await db.query(`update drafts set status = 'sent', sent_at = now() where id = $1`, [draft.id])).affectedRows, 0);
      assert.equal((await db.query(`update drafts set content = 'no opt-out' where id = $1`, [draft.id])).affectedRows, 0);
      assert.equal((await db.query(`delete from drafts where id = $1`, [draft.id])).affectedRows, 0);
      await assert.rejects(db.query(`insert into exclusions (kind, value) values ('email', 'direct@example.com')`), /row-level security/);
      assert.ok((await all('select id from drafts')).length > 0); // reading stays open
    });
  }
  // A person writes no exclusion directly either, of any kind (migration 14: exclude_company, remove_exclusion).
  const entry = await one(`insert into exclusions (kind, name, name_key) values ('company', 'Still direct', 'still direct') returning id`);
  await asOwner(async () => {
    await assert.rejects(db.query(`insert into exclusions (kind, name, name_key) values ('company', 'Direct', 'direct')`), /row-level security/);
    assert.equal((await db.query(`delete from exclusions where kind = 'email'`)).affectedRows, 0);
    assert.equal((await db.query('delete from exclusions where id = $1', [entry.id])).affectedRows, 0);
  });
  await db.query('delete from exclusions where id = $1', [entry.id]);
  assert.equal((await one('select status from drafts where id = $1', [draft.id])).status, 'pending');
  await signedOut(async () => {
    for (const sql of [`select create_draft('{}')`, 'select approve_draft(1)', 'select mark_draft_sent(1)', `select add_do_not_contact('email', 'a@b.example')`,
      'select outreach_queue()', 'select followups_due()', 'select outreach_report()', 'select outreach_settings()', 'select first_approach_options(1)']) {
      await assert.rejects(db.query(sql), /permission denied/, sql);
    }
  });
  const open = await all(`select p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname in ('create_draft', 'update_draft', 'approve_draft', 'reject_draft', 'mark_draft_sent',
      'approve_and_mark_draft_sent', 'log_sent_message', 'add_do_not_contact', 'remove_do_not_contact', 'opt_out_contact',
      'save_outreach_settings', 'save_message_template', 'outreach_queue', 'first_approach_options', 'followups_due', 'outreach_report',
      'outreach_settings') and has_function_privilege('anon', p.oid, 'execute')`);
  assert.deepEqual(open, []);
});

test('R-OUT-12..17: edit while pending, approve, reject with a note, mark sent with a timeline entry', async () => {
  const lead = await newLead(israel);
  const contact = await newContact(israel);
  await db.query(`update leads set last_activity_at = now() - interval '10 days' where id = $1`, [lead]);
  await asOwner(async () => {
    const draft = await approach(lead, contact.id);
    const edited = await one('select * from update_draft($1, $2, $3)', [draft.id, 'פרסומת: New subject', `Better\n\n${OPT_OUT_EN}`]);
    assert.deepEqual([edited.subject, edited.content, edited.original_content], ['פרסומת: New subject', `Better\n\n${OPT_OUT_EN}`, draft.content]);
    await refused(db.query('select update_draft($1)', [draft.id]), '22023', /Nothing to change/);
    await refused(db.query(`select update_draft($1, null, '')`, [draft.id]), '22023', /content is empty/);
    await refused(db.query('select mark_draft_sent($1)', [draft.id]), '23514', /Only an approved draft/);
    const approved = await one('select * from approve_draft($1, $2)', [draft.id, 'Fine']);
    assert.deepEqual([approved.status, approved.reviewed_by, approved.review_note], ['approved', owner, 'Fine']);
    await refused(db.query(`select update_draft($1, null, 'late')`, [draft.id]), '23514', /Only a pending draft/);
    await refused(db.query('select approve_draft($1)', [draft.id]), '23514', /Only a pending draft can be approved/);
    await refused(db.query(`select reject_draft($1, 'x')`, [draft.id]), '23514', /Only a pending draft can be rejected/);
    await refused(db.query(`select mark_draft_sent($1, now() + interval '1 hour')`, [draft.id]), '23514', /future/);
    await refused(db.query(`select mark_draft_sent($1, now() - interval '1 day')`, [draft.id]), '23514', /before the approval/);
    const sent = await one('select * from mark_draft_sent($1)', [draft.id]);
    assert.deepEqual([sent.status, sent.sent_by], ['sent', owner]);
    const activity = await one('select company_id, lead_id, contact_id, channel, direction, summary, user_id from activities where lead_id = $1', [lead]);
    assert.deepEqual(activity, { company_id: israel, lead_id: lead, contact_id: contact.id, channel: 'email', direction: 'outbound',
      summary: 'פרסומת: New subject', user_id: owner });
    assert.ok(Date.now() - new Date((await one('select last_activity_at from leads where id = $1', [lead])).last_activity_at).getTime() < 60000);

    const other = await approach(lead, (await newContact(israel)).id);
    await refused(db.query(`select reject_draft($1, ' ')`, [other.id]), '22023', /note is empty/);
    await refused(db.query('select reject_draft($1, $2)', [other.id, 'x'.repeat(501)]), '22023', /longer than 500/);
    const rejected = await one(`select * from reject_draft($1, 'Not now')`, [other.id]);
    assert.deepEqual([rejected.status, rejected.review_note], ['rejected', 'Not now']);

    // R-OUT-16: LinkedIn has no subject, so the timeline shows the first line that is not the mark.
    const linked = await approach(lead, (await newContact(israel)).id, { channel: 'linkedin', subject: undefined, content: '\n  Hi Noa  \nMore' });
    const done = await one('select * from approve_and_mark_draft_sent($1)', [linked.id]);
    assert.equal(done.status, 'sent');
    assert.equal((await one(`select summary from activities where channel = 'linkedin' and lead_id = $1`, [lead])).summary, 'Hi Noa');
    await refused(db.query('select approve_draft(999999)'), 'P0002', /Draft 999999/);
  });
});

test('R-OUT-13, R-OUT-15, R-ORS: a change after writing blocks the draft at approval or at sending', async () => {
  const lead = await newLead(israel);
  await asOwner(async () => {
    // The opt-out sentence changed after the draft was written: approval refuses until the text has the new one.
    const draft = await approach(lead, (await newContact(israel)).id);
    await one(`select save_outreach_settings('{"opt_out_en": "Reply STOP to opt out."}')`);
    const queue = await one('select blockers from outreach_queue() where draft_id = $1', [draft.id]);
    assert.deepEqual(queue.blockers, ['missing_opt_out']);
    await refused(db.query('select approve_draft($1)', [draft.id]), '23514', /opt-out sentence/, 'missing_opt_out');
    await one('select update_draft($1, null, $2)', [draft.id, 'Hello\n\nReply STOP to opt out.']);
    await one('select approve_draft($1)', [draft.id]);
    await one(`select save_outreach_settings($1::jsonb)`, [json({ opt_out_en: OPT_OUT_EN })]);
    // Marking sent does not check the text again (R-OUT-15) ...
    // ... but it does check the recipient: a do-not-contact entry after the approval blocks it.
    const contact = (await one('select contact_id from drafts where id = $1', [draft.id])).contact_id;
    await one(`select add_do_not_contact('email', (select email from contacts where id = $1))`, [contact]);
    assert.deepEqual((await one('select blockers from outreach_queue() where draft_id = $1', [draft.id])).blockers, ['suppressed']);
    await refused(db.query('select mark_draft_sent($1)', [draft.id]), '23514', /do-not-contact/, 'suppressed');

    // The mark removed by an edit: approval refuses (R-LEG-12).
    const marked = await approach(lead, (await newContact(israel)).id);
    await one('select update_draft($1, $2)', [marked.id, 'Hello']);
    await refused(db.query('select approve_draft($1)', [marked.id]), '23514', /must start with "פרסומת"/, 'missing_mark');
    // A country no longer cleared, and a role check that ran out, block approval too (R-LEG-05, R-LEG-07).
    const germanLead = await newLead(germany);
    await one(`select save_outreach_settings('{"cleared_countries": ["Israel", "Germany", "Germany"]}')`);
    assert.deepEqual((await one('select outreach_settings() as s')).s.cleared_countries, ['Israel', 'Germany']);
    const german = await approach(germanLead, (await newContact(germany)).id);
    assert.equal(german.subject, 'Hello'); // no mark outside Israel
    await one(`select save_outreach_settings('{"cleared_countries": ["Israel"]}')`);
    await refused(db.query('select approve_draft($1)', [german.id]), '23514', /not cleared/, 'country_not_cleared');
    const stale = await approach(lead, (await newContact(israel)).id);
    await asDatabase(`update contacts set verified_at = now() - interval '31 days' where id = $1`, [stale.contact_id]);
    await refused(db.query('select approve_draft($1)', [stale.id]), '23514', /current role/, 'role_unchecked');
  });
});

test('R-DNC-05..08: opting out lists the addresses (never the domain) and withdraws every waiting draft at once', async () => {
  const lead = await newLead(israel);
  const contact = await newContact(israel, { whatsapp_consent: true });
  await sentApproach(lead, contact.id);
  await asOwner(async () => {
    const waiting = await draftFor({ kind: 'approach_followup', contact_id: contact.id, content: 'Again' });
    await refused(db.query(`select opt_out_contact($1, ' ')`, [contact.id]), '22023', /reason is empty/);
    const result = await one(`select * from opt_out_contact($1, 'Asked by phone')`, [contact.id]);
    assert.ok(result.opted_out_at);
    const listed = await all(`select kind, value, reason, contact_id from exclusions where contact_id = $1 order by kind`, [contact.id]);
    assert.deepEqual(listed, [
      { kind: 'email', value: contact.email, reason: 'Asked by phone', contact_id: contact.id },
      { kind: 'linkedin', value: contact.linkedin_url.replace('www.', '').replace(/\/$/, ''), reason: 'Asked by phone', contact_id: contact.id },
      { kind: 'phone', value: contact.phone.replace(/\D/g, ''), reason: 'Asked by phone', contact_id: contact.id },
    ]);
    const statuses = await all('select status, review_note from drafts where contact_id = $1 order by id', [contact.id]);
    assert.deepEqual(statuses, [{ status: 'sent', review_note: null }, { status: 'rejected', review_note: 'Recipient opted out' }]);
    assert.equal(waiting.status, 'pending');
    await refused(db.query(`select opt_out_contact($1, 'again')`, [contact.id]), '23514', /already opted out/);
    await refused(draftFor({ kind: 'approach_followup', contact_id: contact.id, content: 'x' }), '23514', null);
    await refused(db.query('select log_sent_message($1)', [contact.id]), '23514', /asked not to be contacted/, 'opted_out');
  });
  // An approved draft is withdrawn as well.
  const second = await newContact(israel);
  await asOwner(async () => {
    const draft = await approach(lead, second.id);
    await one('select approve_draft($1)', [draft.id]);
    await one(`select opt_out_contact($1, 'Replied remove')`, [second.id]);
    assert.equal((await one('select status from drafts where id = $1', [draft.id])).status, 'rejected');
  });
});

test('R-DNC-04: a person removes an address; a company exclusion is not removed here', async () => {
  const company = await one(`insert into exclusions (kind, name, name_key) values ('company', 'Kept', 'kept') returning id`);
  await asOwner(async () => {
    const entry = await one(`select * from add_do_not_contact('domain', 'remove-me.example', 'test')`);
    assert.equal((await one('select (remove_do_not_contact($1)).value', [entry.id])).value, 'remove-me.example');
    await refused(db.query('select remove_do_not_contact($1)', [entry.id]), 'P0002');
    await refused(db.query('select remove_do_not_contact($1)', [company.id]), '23514', /Only a do-not-contact entry/);
    await refused(db.query(`select add_do_not_contact('email', $1)`, ['x'.repeat(301)]), '22023', /longer than 300/);
    await refused(db.query(`select add_do_not_contact('email', 'a@b.example', null, 999999)`), 'P0002');
  });
});

test('R-FUP-01..08, R-FUP-10: a follow-up after a sent first approach, when due, on the same channel, up to the limit', async () => {
  const lead = await newLead(israel);
  const contact = await newContact(israel);
  const followup = (fields = {}) => draftFor({ kind: 'approach_followup', contact_id: contact.id, content: 'Just checking in', ...fields });
  await asOwner(() => refused(followup(), '23514', /No first approach was sent/, 'no_first_approach'));
  const first = await sentApproach(lead, contact.id, {}, 3);
  await asOwner(async () => {
    const due = new Date(Date.now() - 3 * DAY + 7 * DAY).toISOString().slice(0, 10);
    await refused(followup(), '23514', new RegExp(`A follow-up is due from ${due}`), 'not_due');
    assert.equal((await all('select * from followups_due() where contact_id = $1', [contact.id])).length, 0);
  });
  await db.query(`update drafts set sent_at = now() - interval '8 days' where id = $1`, [first.id]);
  await asOwner(async () => {
    const listed = await one('select * from followups_due() where contact_id = $1', [contact.id]);
    assert.deepEqual([listed.number, listed.max, listed.channel, listed.lead_id, listed.first_approach_id, listed.blockers], [1, 3, 'email', lead, first.id, []]);
    assert.equal((await all('select * from followups_due($1) where contact_id = $2', [colleague, contact.id])).length, 0);
    await refused(followup({ channel: 'linkedin' }), '23514', /same channel as the first approach \(email\)/);
    await refused(followup({ lead_id: await newLead(israel) }), '23514', /lead of the first approach/);
    const draft = await followup();
    assert.deepEqual([draft.kind, draft.channel, draft.lead_id, draft.subject], ['approach_followup', 'email', lead, 'פרסומת: Re: Hello']);
    assert.equal(draft.content, `Just checking in\n\n${OPT_OUT_EN}`);
    await refused(followup(), '23514', /already waiting in the approval queue/, 'in_queue');
    await one('select approve_and_mark_draft_sent($1)', [draft.id]);
  });
  // R-LEG-07 applies to follow-ups too.
  await db.query(`update drafts set sent_at = now() - interval '8 days' where contact_id = $1`, [contact.id]);
  await db.query(`update contacts set verified_at = now() - interval '40 days' where id = $1`, [contact.id]);
  await asOwner(async () => {
    assert.deepEqual((await one('select blockers from followups_due() where contact_id = $1', [contact.id])).blockers, ['role_unchecked']);
    await refused(followup(), '23514', /current role/, 'role_unchecked');
  });
  await db.query(`update contacts set verified_at = now() where id = $1`, [contact.id]);
  // R-FUP-11/12: the limit is min(settings, 3); at the limit no follow-up, not even logged by hand.
  await asOwner(async () => {
    await one(`select save_outreach_settings('{"max_followups": 1}')`);
    await refused(followup(), '23514', /The follow-up limit \(1\) for this person is reached/, 'limit');
    await refused(db.query('select log_sent_message($1)', [contact.id]), '23514', /limit \(1\)/, 'limit');
    await one(`select save_outreach_settings('{"max_followups": 3}')`);
  });
  // R-FUP-06: a reply recorded on the lead stops follow-ups.
  await db.query(`update leads set replied_at = now() where id = $1`, [lead]);
  await asOwner(() => refused(followup(), '23514', /replied/, 'replied'));
});

test('R-FUP-09: a follow-up sent outside the CRM is logged with a timeline entry, and only to someone who may be contacted', async () => {
  const lead = await newLead(israel);
  const contact = await newContact(israel, { preferred_language: 'he' });
  await asOwner(() => refused(db.query('select log_sent_message($1)', [contact.id]), '23514', /No first approach/));
  await sentApproach(lead, contact.id, { channel: 'linkedin', subject: undefined }, 2);
  await asOwner(async () => {
    await refused(db.query(`select log_sent_message($1, now() + interval '1 day')`, [contact.id]), '23514', /future/);
    await refused(db.query(`select log_sent_message($1, now() - interval '5 days')`, [contact.id]), '23514', /before the first approach/);
    // Not due yet and the role check does not matter: the message already went.
    const logged = await one('select * from log_sent_message($1)', [contact.id]);
    assert.deepEqual([logged.kind, logged.channel, logged.status, logged.sent_by, logged.lead_id, logged.content],
      ['approach_followup', 'linkedin', 'sent', owner, lead, 'פנייה חוזרת שנשלחה מחוץ למערכת; נרשמה ידנית.']);
    const activity = await one(`select channel, direction, summary from activities where lead_id = $1 and channel = 'linkedin' order by id desc limit 1`, [lead]);
    assert.deepEqual(activity, { channel: 'linkedin', direction: 'outbound', summary: logged.content });
    await one(`select add_do_not_contact('linkedin', $1)`, [contact.linkedin_url]);
    await refused(db.query('select log_sent_message($1)', [contact.id]), '23514', /do-not-contact/, 'suppressed');
  });
});

test('the follow-up state in SQL matches followupState() of packages/domain', async () => {
  const company = await newCompany('Israel');
  const lead = await newLead(company);
  const scenarios = [
    [],
    [{ kind: 'first_approach', status: 'sent', days: 10 }],
    [{ kind: 'first_approach', status: 'sent', days: 3 }],
    [{ kind: 'first_approach', status: 'sent', days: 20 }, { kind: 'approach_followup', status: 'sent', days: 12 }, { kind: 'approach_followup', status: 'pending' }],
    [{ kind: 'first_approach', status: 'sent', days: 30 }, { kind: 'approach_followup', status: 'sent', days: 20 }, { kind: 'approach_followup', status: 'sent', days: 15 },
      { kind: 'approach_followup', status: 'sent', days: 9 }],
    [{ kind: 'first_approach', status: 'sent', days: 30 }, { kind: 'approach_followup', status: 'rejected' }, { kind: 'approach_followup', status: 'approved' }],
    [{ kind: 'first_approach', status: 'sent', days: 9, replied: true }],
  ];
  for (const scenario of scenarios) {
    const contact = await newContact(company);
    const target = scenario.some((d) => d.replied) ? await newLead(company) : lead;
    if (scenario.some((d) => d.replied)) await db.query('update leads set replied_at = now() where id = $1', [target]);
    const drafts = [];
    for (const d of scenario) {
      const sentAt = d.status === 'sent' ? new Date(Date.now() - d.days * DAY).toISOString() : null;
      await db.query(`insert into drafts (kind, lead_id, company_id, contact_id, language, content, status, created_by, sent_at)
        values ($1, $2, $3, $4, 'en', 'x', $5, $6, $7)`, [d.kind, target, company, contact.id, d.status, owner, sentAt]);
      drafts.push({ kind: d.kind, status: d.status, sent_at: sentAt });
    }
    const sql = (await asOwner(() => one('select private.followup_state($1) as s', [contact.id]))).s;
    const ts = followupState(drafts, { max_followups: 3, followup_after_days: 7 }, new Date(), scenario.some((d) => d.replied));
    assert.deepEqual(sql, ts, JSON.stringify(scenario));
  }
});

test('R-SET-01, R-ORS-01..02, R-FUP-11: outreach settings are checked as the old screen checked them', async () => {
  await asOwner(async () => {
    const bad = [
      [{ max_followups: 4 }, /max_followups must be a whole number from 1 to 3/],
      [{ max_followups: 1.5 }, /from 1 to 3/],
      [{ followup_after_days: 0 }, /from 1 to 60/],
      [{ stale_days: 366 }, /from 1 to 365/],
      [{ stale_days: '14' }, /whole number/],
      [{ opt_out_en: ' ' }, /opt_out_en is empty/],
      [{ opt_out_he: 'x'.repeat(301) }, /longer than 300/],
      [{ cleared_countries: Array.from({ length: 101 }, (_, i) => `C${i}`) }, /at most 100 items/],
      [{ cleared_countries: ['x'.repeat(81)] }, /longer than 80/],
      [{ cleared_countries: 'Israel' }, /must be a list/],
      [{ company_name: 'x'.repeat(121) }, /longer than 120/],
      [{ ai_tasks: {} }, /unknown field\(s\): ai_tasks/],
    ];
    for (const [payload, message] of bad) await refused(one('select save_outreach_settings($1::jsonb)', [json(payload)]), '22023', message);
    // Absent or null keeps the old value; an empty company name keeps it too (the old screen did).
    const saved = (await one(`select save_outreach_settings('{"followup_after_days": 10, "company_name": "", "opt_out_he": null}') as s`)).s;
    assert.deepEqual([saved.followup_after_days, saved.company_name, saved.opt_out_he], [10, 'YMT Group', OPT_OUT_HE]);
    await one(`select save_outreach_settings('{"followup_after_days": 7}')`);
    assert.equal((await one(`select actor_id from audit_log where entity = 'settings' and entity_id = 'followup_after_days' order by id desc limit 1`)).actor_id, owner);
    // A person does not write settings directly (migration 14); the table checks every writer too.
    assert.equal((await db.query(`update settings set value = '9' where key = 'max_followups'`)).affectedRows, 0);
  });
  await assert.rejects(db.query(`update settings set value = '9' where key = 'max_followups'`), /settings_values/);
  await assert.rejects(db.query(`insert into settings (key, value) values ('max_followups', '9') on conflict (key) do update set value = excluded.value`), /settings_values/);
});

test('message templates: one per kind and language, saved by a person', async () => {
  await asOwner(async () => {
    const saved = await one(`select * from save_message_template('approach_followup', 'en', ' Follow-up ', 'Re: {{subject}}', 'Hi {{first_name}}')`);
    assert.deepEqual([saved.name, saved.subject, saved.body], ['Follow-up', 'Re: {{subject}}', 'Hi {{first_name}}']);
    const again = await one(`select * from save_message_template('approach_followup', 'en', 'Second', null, 'Body')`);
    assert.deepEqual([again.id, again.name, again.subject], [saved.id, 'Second', null]);
    await refused(db.query(`select save_message_template('quote', 'en', 'n', null, 'b')`), '22023', /kind must be one of/);
    await refused(db.query(`select save_message_template('approach_followup', 'fr', 'n', null, 'b')`), '22023', /language must be one of/);
    await refused(db.query(`select save_message_template('approach_followup', 'he', 'n', null, ' ')`), '22023', /body is empty/);
    await refused(db.query(`select save_message_template('approach_followup', 'he', $1, null, 'b')`, ['x'.repeat(121)]), '22023', /longer than 120/);
  });
});

test('R-LEG-13: the reasons a first approach cannot go, per contact and channel', async () => {
  const company = await newCompany('Israel');
  const lead = await newLead(company);
  const ready = await newContact(company, { phone: null, full_name: 'Avi' });
  await newContact(company, { status: 'suggested', department: null, full_name: 'Suggested' });
  await asOwner(async () => {
    const rows = await all('select contact_id, channel, blockers from first_approach_options($1)', [lead]);
    assert.deepEqual(rows, [
      { contact_id: ready.id, channel: 'email', blockers: [] },
      { contact_id: ready.id, channel: 'linkedin', blockers: [] },
      { contact_id: ready.id, channel: 'whatsapp', blockers: ['no_phone'] },
    ]);
    await refused(db.query('select * from first_approach_options(999999)'), 'P0002');
  });
});

test('R-VIEW-05/06: the outreach report counts messages, replies, meetings and outcomes per owner and template', async () => {
  const fresh = await createDatabase();
  const me = await addMember(fresh, 'r@example.com', 'Reporter');
  const q = async (sql, params = []) => (await fresh.query(sql, params)).rows[0];
  const company = (await q(`insert into companies (name, industry, country) values ('R', 'Food', 'Israel') returning id`)).id;
  const template = (await q(`insert into search_templates (code, name) values ('RP1', 'Report') returning id`)).id;
  const lead = async (fields) => (await q(`insert into leads (company_id, origin, target_country, need_type, business_need, status, owner_id, search_template_id, stage, close_reason, closed_at, replied_at)
    values ($1, 'manual', 'India', 'other', 'n', $2, $3, $4, $5, $6, $7, $8) returning id`,
  [company, fields.status ?? 'open', me, template, fields.stage ?? null, fields.close_reason ?? null, fields.closed_at ?? null, fields.replied_at ?? null])).id;
  const sent = (leadId, kind, channel) => fresh.query(`insert into drafts (kind, channel, lead_id, company_id, language, content, status, created_by, sent_at)
    values ($1, $2, $3, $4, 'en', 'x', 'sent', $5, now() - interval '1 day')`, [kind, channel, leadId, company, me]);
  const positive = await lead({ stage: 'meeting', replied_at: new Date().toISOString() });
  await sent(positive, 'first_approach', 'email');
  await sent(positive, 'approach_followup', 'email');
  const negative = await lead({ status: 'lost', close_reason: 'not_interested', closed_at: new Date().toISOString() });
  await sent(negative, 'first_approach', 'linkedin');
  const silent = await lead({ status: 'lost', close_reason: 'no_answer', closed_at: new Date().toISOString() });
  await sent(silent, 'first_approach', 'whatsapp');
  const waiting = await lead({});
  await sent(waiting, 'first_approach', 'email');
  await fresh.query(`insert into drafts (kind, lead_id, company_id, language, content, created_by) values ('approach_followup', $1, $2, 'en', 'x', $3)`, [waiting, company, me]);
  await fresh.query(`insert into meetings (company_id, lead_id, title, scheduled_at) values ($1, $2, 'Intro', now())`, [company, positive]);
  await lead({ status: 'needs_review' }); // not counted
  const report = await asRequest(fresh, person(me), () => q('select * from outreach_report()'));
  assert.deepEqual(report, {
    owner_id: me, owner_name: 'Reporter', search_template_id: template, template_code: 'RP1',
    approached: 4, messages_sent: 5, first_approaches_sent: 4, followups_sent: 1, sent_email: 3, sent_linkedin: 1, sent_whatsapp: 1,
    replied: 1, meetings: 1, positive: 1, negative: 1, no_answer: 1, waiting: 1, won: 0,
    close_reasons: { no_answer: 1, not_interested: 1, not_relevant: 0, other: 0 }, response_rate: 50, drafts_waiting: 1, drafts_rejected: 0,
  });
  const empty = await asRequest(fresh, person(me), () => fresh.query(`select * from outreach_report('2020-01-01', '2020-01-31')`));
  assert.deepEqual(empty.rows.map((r) => r.drafts_waiting), [1]); // only the queue, which is "now"
  await asRequest(fresh, person(me), () => refused(fresh.query(`select * from outreach_report('2026-02-01', '2026-01-01')`), '22023', /start date/));
});
