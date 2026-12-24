import { describe, expect, it } from 'vitest';
import { FakeDb, ok, refused } from './fakeDb.ts';
import { call } from './helpers.ts';

const PERSON = { company_id: 8, full_name: 'Dana Levi', job_title: 'VP Sales', source_url: 'https://aqua.co.il/team/#dana',
  quote: 'Dana Levi, VP Sales, dana@aqua.co.il', email: 'dana@aqua.co.il', linkedin_url: 'http://il.linkedin.com/in/danalevi' };

describe('suggest_contact', () => {
  it('calls the suggest_contact gate with the payload and shows what was stored', async () => {
    const db = new FakeDb().fn('suggest_contact', ok({ id: 12, status: 'suggested', full_name: 'Dana Levi', job_title: 'VP Sales', email: 'dana@aqua.co.il',
      linkedin_url: 'https://il.linkedin.com/in/danalevi', phone: null, lead_id: 55, via_agent: true }));
    const { value } = await call(db, 'suggest_contact', { ...PERSON, lead_id: 55 });
    expect(db.rpcCalls[0]).toEqual(['suggest_contact', { p_contact: { ...PERSON, lead_id: 55 } }]);
    expect(value).toEqual({ result: 'suggested', contact_id: 12, status: 'suggested', full_name: 'Dana Levi', job_title: 'VP Sales',
      email: 'dana@aqua.co.il', linkedin_url: 'https://il.linkedin.com/in/danalevi', phone: null, lead_id: 55 });
    expect(db.queries).toEqual([]);
  });

  it('answers a person the company already has, with the contact id', async () => {
    const db = new FakeDb().fn('suggest_contact', { data: null, error: { message: 'Dana Levi is already a contact of this company (contact 3, dismissed).',
      code: '23505', details: '3' } });
    const { isError, value } = await call(db, 'suggest_contact', PERSON);
    expect(isError).toBe(false);
    expect(value).toEqual({ result: 'already_known', contact_id: 3,
      message: 'Already exists: Dana Levi is already a contact of this company (contact 3, dismissed). – 3' });
  });

  it('passes on the other refusals', async () => {
    const db = new FakeDb().fn('suggest_contact', refused('This person\'s address is on the do-not-contact list.', '23514'));
    expect((await call(db, 'suggest_contact', PERSON)).value).toBe('Refused by a CRM rule: This person\'s address is on the do-not-contact list.');
    expect((await call(new FakeDb(), 'suggest_contact', { ...PERSON, source_url: 'nope' })).isError).toBe(true);
  });
});

describe('create_draft_message', () => {
  it('sends the payload of create_draft and shows the stored text', async () => {
    const db = new FakeDb().fn('create_draft', ok({ id: 5, status: 'pending', kind: 'first_approach', channel: 'email', language: 'he', subject: 'פרסומת: שלום',
      content: 'שלום\n\nלהסרה השיבו "הסר"', lead_id: 55, recipient_email: 'dana@aqua.co.il', recipient_linkedin: null, recipient_phone: null }));
    const { value } = await call(db, 'create_draft_message', { kind: 'first_approach', channel: 'email', lead_id: 55, contact_id: 12, language: 'he', subject: 'שלום', content: 'שלום' });
    expect(db.rpcCalls[0]).toEqual(['create_draft', { p_draft: { kind: 'first_approach', channel: 'email', lead_id: 55, contact_id: 12, language: 'he', subject: 'שלום', content: 'שלום' } }]);
    expect(value).toMatchObject({ result: 'pending_approval', draft_id: 5, status: 'pending', to: 'dana@aqua.co.il', subject: 'פרסומת: שלום' });
  });

  it('needs a lead and channel for a first approach, not for a follow-up', async () => {
    const db = new FakeDb().fn('create_draft', ok({ id: 6, status: 'pending', recipient_email: null, recipient_linkedin: null, recipient_phone: '972' }));
    expect((await call(db, 'create_draft_message', { kind: 'first_approach', contact_id: 12, content: 'x' })).value).toBe('A first approach needs lead_id and channel.');
    await call(db, 'create_draft_message', { kind: 'approach_followup', contact_id: 12, content: 'Following up' });
    expect(db.rpcCalls[0]).toEqual(['create_draft', { p_draft: { kind: 'approach_followup', contact_id: 12, content: 'Following up' } }]);
  });

  it('shows the outreach gate\'s refusal', async () => {
    const db = new FakeDb().fn('create_draft', refused('This person opted out of contact.', '23514'));
    expect((await call(db, 'create_draft_message', { kind: 'approach_followup', contact_id: 12, content: 'x' })).value)
      .toBe('Refused by a CRM rule: This person opted out of contact.');
  });
});

describe('notes and tasks', () => {
  it('adds an internal note through the add_note gate', async () => {
    const db = new FakeDb().fn('add_note', ok({ id: 90, occurred_at: '2026-12-14T10:00:00.000Z', channel: 'note' }));
    expect((await call(db, 'add_note', { company_id: 8, lead_id: 55, summary: 'Checked their Japan page.' })).value)
      .toEqual({ result: 'added', activity_id: 90, occurred_at: '2026-12-14T10:00:00.000Z' });
    expect(db.rpcCalls[0]).toEqual(['add_note', { p_company_id: 8, p_summary: 'Checked their Japan page.', p_lead_id: 55, p_contact_id: null }]);
  });

  it('creates a task for the person, or for another listed person by e-mail, through the create_task gate', async () => {
    const db = new FakeDb().fn('create_task', ok({ id: 4, assignee_id: 'user-1', company_id: 8, due_date: null }), ok({ id: 5, assignee_id: 'user-2',
      company_id: null, due_date: '2026-12-20' })).table('profiles', ok({ id: 'user-2' }), ok(null));
    expect((await call(db, 'create_task', { description: 'Move lead 55 to meeting', lead_id: 55 })).value)
      .toEqual({ result: 'created', task_id: 4, assignee_id: 'user-1', company_id: 8, due_date: null });
    expect(db.rpcCalls[0]).toEqual(['create_task', { p_description: 'Move lead 55 to meeting', p_assignee_id: 'user-1', p_due_date: null, p_company_id: null, p_lead_id: 55 }]);
    expect((await call(db, 'create_task', { description: 'Call', assignee_email: 'Amitai@YMT.example', due_date: '2026-12-20' })).value.assignee_id).toBe('user-2');
    expect(db.on('profiles')[0]?.argsOf('eq')).toEqual(['email', 'amitai@ymt.example']);
    expect((await call(db, 'create_task', { description: 'Call', assignee_email: 'nobody@x.com' })).value).toBe('nobody@x.com is not on the YMT list.');
  });

  it('writes the brief of a company through the save_company_brief gate, with the known parts only', async () => {
    const db = new FakeDb().fn('save_company_brief', ok({ why: 'משרד חדש', via_agent: true }));
    expect((await call(db, 'save_company_brief', { company_id: 8, why: 'משרד חדש' })).value)
      .toEqual({ result: 'saved', company_id: 8, brief: { why: 'משרד חדש', via_agent: true } });
    expect(db.rpcCalls[0]).toEqual(['save_company_brief', { p_company_id: 8, p_brief: { why: 'משרד חדש' } }]);
    expect((await call(db, 'save_company_brief', { company_id: 8, home: 'maybe' })).isError).toBe(true);
  });

  it('changes a search template through the agent_save_search_template gate: criteria with a note, the owner by e-mail', async () => {
    const db = new FakeDb().fn('agent_save_search_template', ok({ id: 3, code: 'OM1', owner_id: 'user-2', current_version_id: 41 }))
      .table('profiles', ok({ id: 'user-2' }));
    expect((await call(db, 'update_search_template', { search_template_id: 3, changes: { instructions: 'Methods: business-press' },
      change_note: 'Methods line', owner_email: 'Omer@YMT.example' })).value)
      .toEqual({ result: 'saved', search_template_id: 3, code: 'OM1', owner_id: 'user-2', current_version_id: 41 });
    expect(db.rpcCalls[0]).toEqual(['agent_save_search_template', { p_template_id: 3, p_changes: { instructions: 'Methods: business-press' },
      p_change_note: 'Methods line', p_owner_id: 'user-2' }]);
    expect((await call(db, 'update_search_template', { search_template_id: 3, changes: { instructions: 'x' } })).value).toBe('A new version needs a change_note.');
    expect((await call(db, 'update_search_template', { search_template_id: 3 })).value).toBe('Give changes, owner_email, or both.');
    expect((await call(db, 'update_search_template', { search_template_id: 3, changes: { status: 'paused' }, change_note: 'n' })).isError).toBe(true);
  });

  it('explains a row-level-security refusal as an agent limit', async () => {
    const db = new FakeDb().fn('add_note', refused('new row violates row-level security policy for table "activities"', '42501'));
    const { isError, value } = await call(db, 'add_note', { company_id: 8, summary: 'x' });
    expect(isError).toBe(true);
    expect(value).toContain('an agent may only add and propose');
  });
});
