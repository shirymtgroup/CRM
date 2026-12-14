// What an agent adds and proposes outside a search session: a suggested contact, a draft message, a note on the
// timeline, a task for a person. Each is a gate function of the database (suggest_contact, add_note, create_task of
// migration 13; create_draft of migration 11): an agent has no direct insert left on these tables. The via_agent mark
// and the audit log are written by the database.

import { DRAFT_CHANNELS, DRAFT_KINDS, LANGUAGES } from '../domain.ts';
import { DbError, rows } from '../db.ts';
import { InputError, day, id, object, oneOf, text, url } from '../schema.ts';
import { defineTool } from '../tool.ts';

/** The contact row suggest_contact returns, reduced to what is shown. */
interface ContactRow { id: number; status: string; full_name: string; job_title: string | null; email: string | null; linkedin_url: string | null;
  phone: string | null; lead_id: number | null }

export const suggestContact = defineTool<{ company_id: number; full_name: string; job_title: string; source_url: string; quote: string; lead_id?: number;
  email?: string; linkedin_url?: string; phone?: string }>({
  name: 'suggest_contact',
  title: 'Suggest a contact',
  description: 'A decision maker at a company, with job title and the page and quote that name them. It is stored as a suggested contact; '
    + 'a person confirms or dismisses it. An e-mail or phone is kept only when the quote shows it (e-mail: a business address); LinkedIn '
    + 'only as a personal profile. Refused when the company already has this person or an address is on the do-not-contact list.',
  readOnly: false,
  inputSchema: object({
    company_id: id('The company.'),
    full_name: text('The person\'s name.', { maxLength: 120 }),
    job_title: text('Their job title.', { maxLength: 150 }),
    source_url: url('The page that names them.'),
    quote: text('The sentence on that page that names them.', { maxLength: 600 }),
    lead_id: id('The lead this person is for (of the same company).'),
    email: text('A business e-mail shown in the quote.', { maxLength: 200 }),
    linkedin_url: text('Their personal LinkedIn profile.', { maxLength: 300 }),
    phone: text('A phone number shown in the quote.', { maxLength: 40 }),
  }, ['company_id', 'full_name', 'job_title', 'source_url', 'quote']),
  async run(args, { db }) {
    const payload = Object.fromEntries(Object.entries(args).filter(([, value]) => value !== undefined));
    try {
      const contact = await rows<ContactRow>(db.rpc('suggest_contact', { p_contact: payload }));
      return { result: 'suggested', contact_id: contact.id, status: contact.status, full_name: contact.full_name, job_title: contact.job_title,
        email: contact.email, linkedin_url: contact.linkedin_url, phone: contact.phone, lead_id: contact.lead_id };
    } catch (error) {
      // Already a contact of the company: not a failure of the research, so it is answered, with the contact's id.
      if (error instanceof DbError && error.code === '23505') {
        return { result: 'already_known', contact_id: error.detail ? Number(error.detail) : null, message: error.message };
      }
      throw error;
    }
  },
});

export const createDraftMessage = defineTool<{ kind: string; contact_id: number; content: string; channel?: string; lead_id?: number; language?: string; subject?: string }>({
  name: 'create_draft_message',
  title: 'Write a draft message',
  description: 'A first approach (needs lead_id and channel) or a follow-up (takes its first approach\'s lead and channel) to a confirmed '
    + 'contact. The CRM applies the outreach rules (cleared countries, opt-outs, do-not-contact, the role check, one first approach per '
    + 'person, the follow-up cap), adds the opt-out sentence and the advertisement mark where the law needs them, and puts the draft in the '
    + 'approval queue as pending. Nothing is sent: a person approves it and sends it from their own account.',
  readOnly: false,
  inputSchema: object({
    kind: oneOf(DRAFT_KINDS, 'first_approach or approach_followup.'),
    contact_id: id('A confirmed contact.'),
    content: text('The message text (at most 20,000 characters).', { maxLength: 20000 }),
    channel: oneOf(DRAFT_CHANNELS, 'email, linkedin or whatsapp (required for a first approach).'),
    lead_id: id('The accepted lead (required for a first approach).'),
    language: oneOf(LANGUAGES, 'he or en (default: the contact\'s language).'),
    subject: text('The e-mail subject (a follow-up without one gets "Re: " and the first subject).', { maxLength: 300 }),
  }, ['kind', 'contact_id', 'content']),
  async run(args, { db }) {
    if (args.kind === 'first_approach' && (args.lead_id === undefined || args.channel === undefined)) {
      throw new InputError('A first approach needs lead_id and channel.');
    }
    const payload = Object.fromEntries(Object.entries(args).filter(([, value]) => value !== undefined));
    const draft = await rows<{ id: number; status: string; kind: string; channel: string; language: string; subject: string | null; content: string;
      lead_id: number | null; recipient_email: string | null; recipient_linkedin: string | null; recipient_phone: string | null }>(
      db.rpc('create_draft', { p_draft: payload }));
    return {
      result: 'pending_approval', draft_id: draft.id, status: draft.status, kind: draft.kind, channel: draft.channel, language: draft.language,
      lead_id: draft.lead_id, to: draft.recipient_email ?? draft.recipient_linkedin ?? draft.recipient_phone, subject: draft.subject, content: draft.content,
    };
  },
});

export const addNote = defineTool<{ company_id: number; summary: string; lead_id?: number; contact_id?: number }>({
  name: 'add_note',
  title: 'Add a note',
  description: 'An internal note on a company\'s timeline (optionally about one of its leads or contacts), written as the person you work '
    + 'for and marked as written by the agent.',
  readOnly: false,
  inputSchema: object({
    company_id: id('The company.'),
    summary: text('The note (at most 5,000 characters).', { maxLength: 5000 }),
    lead_id: id('The lead it is about (of the same company).'),
    contact_id: id('The contact it is about (of the same company).'),
  }, ['company_id', 'summary']),
  async run(args, { db }) {
    const note = await rows<{ id: number; occurred_at: string }>(db.rpc('add_note', {
      p_company_id: args.company_id, p_summary: args.summary, p_lead_id: args.lead_id ?? null, p_contact_id: args.contact_id ?? null,
    }));
    return { result: 'added', activity_id: note.id, occurred_at: note.occurred_at };
  },
});

export const createTask = defineTool<{ description: string; assignee_email?: string; due_date?: string; company_id?: number; lead_id?: number }>({
  name: 'create_task',
  title: 'Create a task',
  description: 'A task for a person on the YMT list (default: the person you work for), optionally due on a day and tied to a company or '
    + 'lead. Use it to propose what you may not do yourself, e.g. "Move lead 12 to the meeting stage: they asked for a call".',
  readOnly: false,
  inputSchema: object({
    description: text('What to do (at most 500 characters).', { maxLength: 500 }),
    assignee_email: text('The e-mail of the listed person who should do it (default: the person you work for).', { maxLength: 200 }),
    due_date: day('When it is due (YYYY-MM-DD).'),
    company_id: id('The company it is about.'),
    lead_id: id('The lead it is about (its company is taken when company_id is not given).'),
  }, ['description']),
  async run(args, { db, caller }) {
    let assignee = caller.userId;
    if (args.assignee_email) {
      const person = await rows<{ id: string } | null>(db.from('profiles').select('id').eq('email', args.assignee_email.toLowerCase()).maybeSingle());
      if (!person) throw new InputError(`${args.assignee_email} is not on the YMT list.`);
      assignee = person.id;
    }
    const task = await rows<{ id: number; assignee_id: string; company_id: number | null; due_date: string | null }>(db.rpc('create_task', {
      p_description: args.description, p_assignee_id: assignee, p_due_date: args.due_date ?? null, p_company_id: args.company_id ?? null,
      p_lead_id: args.lead_id ?? null,
    }));
    return { result: 'created', task_id: task.id, assignee_id: task.assignee_id, company_id: task.company_id, due_date: task.due_date };
  },
});

export const WRITE_TOOLS = [suggestContact, createDraftMessage, addNote, createTask];
