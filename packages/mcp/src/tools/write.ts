// What an agent adds and proposes outside a search session: a suggested contact, a draft message, a note on the
// timeline, a task for a person. Each is a gate function of the database (suggest_contact, add_note, create_task of
// migration 13; create_draft of migration 11): an agent has no direct insert left on these tables. The via_agent mark
// and the audit log are written by the database.

import { DRAFT_CHANNELS, DRAFT_KINDS, LANGUAGES } from '../domain.ts';
import { DbError, rows } from '../db.ts';
import { InputError, day, id, integer, listOf, object, oneOf, text, url } from '../schema.ts';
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

const PART = { maxLength: 600 };
const ANSWERS = ['yes', 'no', 'check'] as const;

export const saveCompanyBrief = defineTool<{ company_id: number } & Record<string, unknown>>({
  name: 'save_company_brief',
  title: 'Write the company brief',
  description: 'The short brief shown in the weekly review, where people decide whether a company fits. Write it in plain Hebrew, one or two '
    + 'short sentences a part, only from pages you read. abroad, worth and home each need their source address. What you did not find '
    + 'stays out, or is "check"; never guess. A part you give replaces the stored one, the others stay. Write it after submit_lead created '
    + 'a lead, or when the person asks.',
  readOnly: false,
  inputSchema: object({
    company_id: id('The company.'),
    about: text('What the company does.', PART),
    why: text('Why it may fit YMT now: the dated event.', PART),
    question: text('What is still open and should be checked.', PART),
    abroad: oneOf(ANSWERS, 'Does it already sell or work outside Israel?'),
    abroad_note: text('Where.', PART),
    abroad_url: url('The page that says so.'),
    worth: text('What the company is worth, with the currency (market value or a published valuation). Not its funding.', PART),
    worth_note: text('What the figure is and its date; or, without a figure, what is known.', PART),
    worth_url: url('The page of the figure.'),
    home: oneOf(ANSWERS, 'Are its decisions taken in Israel?'),
    home_note: text('Where the headquarters and the management are.', PART),
    home_url: url('The page that says so.'),
  }, ['company_id']),
  async run({ company_id: companyId, ...brief }, { db }) {
    const saved = await rows<Record<string, unknown>>(db.rpc('save_company_brief', { p_company_id: companyId, p_brief: brief }));
    return { result: 'saved', company_id: companyId, brief: saved };
  },
});

/** The criteria fields an agent may change, as the database's parse_criteria reads them. */
const TEMPLATE_CHANGES = object({
  instructions: text('The instructions for the agent ("הנחיות לסוכן"), the whole new text (at most 20,000 characters).', { maxLength: 20000 }),
  accept_rule: text('When a company fits (at most 3,000 characters).', { maxLength: 3000 }),
  false_positives: listOf(text('One case that looks right but is not.', { maxLength: 500 }), 'The whole new list ("נראה מתאים אבל לא").', { maxItems: 50 }),
  search_terms: listOf(text('One search term.', { maxLength: 300 }), 'The whole new list ("מונחי חיפוש").', { maxItems: 60 }),
  exclusions: listOf(text('One company or kind to leave out.', { maxLength: 300 }), 'The whole new list ("להשאיר בחוץ").', { maxItems: 200 }),
  target_countries: listOf(text('A country.', { maxLength: 100 }), 'The whole new list of target countries.', { minItems: 1, maxItems: 20 }),
  extra_needs: listOf(text('A need in the team\'s words.', { maxLength: 300 }), 'The whole new list of extra needs.', { maxItems: 30 }),
  proposed_service: text('What YMT offers (at most 300 characters).', { maxLength: 300 }),
  employees_min: integer('Fewest employees.', { minimum: 0 }),
  employees_max: integer('Most employees.', { minimum: 0 }),
  revenue_min_usd: integer('Least yearly revenue in US dollars.', { minimum: 0 }),
  revenue_max_usd: integer('Most yearly revenue in US dollars.', { minimum: 0 }),
  revenue_floor_usd: integer('Revenue below which a company is out, in US dollars.', { minimum: 0 }),
}, [], 'Only the fields that change; the rest stay as in the current version. A list replaces the whole list.');

export const updateSearchTemplate = defineTool<{ search_template_id: number; changes?: Record<string, unknown>; change_note?: string; owner_email?: string }>({
  name: 'update_search_template',
  title: 'Change a search template',
  description: 'Saves a new version of a search template\'s criteria (only the fields given change) with a change note, and/or gives the '
    + 'template a new owner. Every save is a new version, shown on the template page with the note and marked as your agent\'s, so a '
    + 'person can see and undo it. Read the template with get_search_template first. Do it only when the person asked for the change. '
    + 'Name, status, code and new templates stay with a person, in the CRM.',
  readOnly: false,
  inputSchema: object({
    search_template_id: id('The template.'),
    changes: TEMPLATE_CHANGES,
    change_note: text('One line on what changed and why (needed with changes).', { maxLength: 3000 }),
    owner_email: text('The e-mail of the listed person who becomes the owner.', { maxLength: 200 }),
  }, ['search_template_id']),
  async run(args, { db }) {
    if (!args.changes && !args.owner_email) throw new InputError('Give changes, owner_email, or both.');
    if (args.changes && !args.change_note) throw new InputError('A new version needs a change_note.');
    let owner: string | null = null;
    if (args.owner_email) {
      const person = await rows<{ id: string } | null>(db.from('profiles').select('id').eq('email', args.owner_email.toLowerCase()).maybeSingle());
      if (!person) throw new InputError(`${args.owner_email} is not on the YMT list.`);
      owner = person.id;
    }
    const template = await rows<{ id: number; code: string; owner_id: string | null; current_version_id: number | null }>(db.rpc('agent_save_search_template', {
      p_template_id: args.search_template_id, p_changes: args.changes ?? null, p_change_note: args.change_note ?? null, p_owner_id: owner,
    }));
    return { result: 'saved', search_template_id: template.id, code: template.code, owner_id: template.owner_id, current_version_id: template.current_version_id };
  },
});

export const WRITE_TOOLS = [suggestContact, createDraftMessage, addNote, createTask, saveCompanyBrief, updateSearchTemplate];
