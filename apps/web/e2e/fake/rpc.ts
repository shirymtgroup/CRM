// The database functions the web app calls, in memory. Each does what its gate in supabase/migrations does, in short:
// the same answer shape, the same refusals for the cases the browser tests reach (outreach blockers come back as code
// 23514 with the codes in DETAIL), the same side effects the screens show afterwards (timeline notes, tasks, stages).
// It is not a second implementation of the rules: the database tests (npm test -w supabase) cover those.

import { boardStatus } from '@ymt/domain';
import type { FakeDb } from './db.ts';
import type { Row, Value } from './schema.ts';

export class RpcError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: string | null;

  constructor(status: number, code: string, message: string, details: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  toJSON() {
    return { code: this.code, message: this.message, details: this.details, hint: null };
  }
}

export interface RpcContext {
  db: FakeDb;
  me: string;
  now: string;
}

type Handler = (context: RpcContext, args: Row) => Value;

const refuse = (message: string): never => {
  throw new RpcError(400, 'P0001', message);
};

const DAY = 86_400_000;
const TRACKER_STATUSES = ['not_started', 'invite_sent', 'invite_accepted', 'linkedin_sent', 'email_sent', 'reminder_sent', 'meeting', 'proposal', 'not_interested', 'no_answer', 'not_relevant'];
const text = (value: Value): string => (typeof value === 'string' ? value : '');
const lower = (value: Value): string => text(value).trim().toLowerCase();

// ---------------------------------------------------------------- settings

const SETTING_DEFAULTS: Record<string, string> = {
  company_name: 'YMT Group',
  stale_days: '14',
  max_followups: '3',
  followup_after_days: '7',
  outreach_cleared_countries: '["Israel"]',
  outreach_optout_he: 'אם אינכם מעוניינים לקבל מאיתנו פניות נוספות, השיבו "הסר" ולא נפנה אליכם שוב.',
  outreach_optout_en: 'If you would prefer not to hear from us, reply "remove" and we will not contact you again.',
};

export function setting(db: FakeDb, key: string): string {
  const row = db.rows('settings').find((item) => item.key === key);
  return row ? text(row.value) : (SETTING_DEFAULTS[key] ?? '');
}

function setSetting(db: FakeDb, key: string, value: string): void {
  const row = db.rows('settings').find((item) => item.key === key);
  if (row) db.update('settings', row, { value });
  else db.insert('settings', { key, value });
}

const clearedCountries = (db: FakeDb): string[] => JSON.parse(setting(db, 'outreach_cleared_countries')) as string[];
const maxFollowups = (db: FakeDb): number => Math.min(Number(setting(db, 'max_followups')), 3);

function outreachSettings(db: FakeDb): Row {
  return {
    company_name: setting(db, 'company_name'), stale_days: Number(setting(db, 'stale_days')), max_followups: maxFollowups(db),
    followup_after_days: Number(setting(db, 'followup_after_days')), cleared_countries: clearedCountries(db),
    opt_out_he: setting(db, 'outreach_optout_he'), opt_out_en: setting(db, 'outreach_optout_en'),
  };
}

// ---------------------------------------------------------------- the outreach gates

const MARK = 'פרסומת';

function blocked(codes: string[]): never {
  const messages: Record<string, string> = {
    suppressed: 'This recipient is on the do-not-contact list.',
    opted_out: 'This person asked not to be contacted.',
    country_not_cleared: 'Outreach to this country is not cleared. It can be cleared under Settings → Outreach rules.',
    role_unchecked: 'Check the person\'s current role on LinkedIn or the company website first (a message needs a check from the last 30 days).',
    missing_opt_out: 'The opt-out sentence of the message\'s language, as the outreach rules say it now, must stay in the message.',
  };
  throw new RpcError(400, '23514', messages[codes[0] ?? ''] ?? `Refused: ${codes[0] ?? ''}`, codes.join(','));
}

function recipientCountry(db: FakeDb, contact: Row): string | null {
  const own = text(contact.country).trim();
  if (own !== '') return own;
  const company = db.find('companies', contact.company_id);
  const country = text(company?.country).trim();
  if (country !== '' && country.toLowerCase() !== 'unknown') return country;
  return company?.israel_connection === 'hq_israel' ? 'Israel' : null;
}

function onDoNotContact(db: FakeDb, email: Value, phone: Value, linkedin: Value): boolean {
  const values = [lower(email), lower(phone).replace(/\D/g, ''), lower(linkedin).replace(/\/+$/, '')].filter((value) => value !== '');
  return db.rows('exclusions').some((entry) => ['email', 'phone', 'linkedin'].includes(text(entry.kind)) && values.includes(lower(entry.value)));
}

function recipientBlockers(db: FakeDb, contact: Row | undefined, channel: string, email: Value, phone: Value, linkedin: Value, now: string): string[] {
  if (!contact) return ['no_contact'];
  const codes: string[] = [];
  if (contact.status !== 'confirmed') codes.push('contact_not_confirmed');
  if (contact.opted_out_at !== null) codes.push('opted_out');
  if (onDoNotContact(db, email, phone, linkedin) || onDoNotContact(db, contact.email, contact.phone, contact.linkedin_url)) codes.push('suppressed');
  const country = recipientCountry(db, contact);
  if (country === null) codes.push('no_country');
  else if (!clearedCountries(db).some((item) => item.trim().toLowerCase() === country.toLowerCase())) codes.push('country_not_cleared');
  const checked = contact.verified === true && contact.verified_at !== null && text(contact.verified_source).trim() !== ''
    && Date.parse(now) - Date.parse(text(contact.verified_at)) <= 30 * DAY;
  if (!checked) codes.push('role_unchecked');
  if (channel === 'email' && text(email).trim() === '') codes.push('no_email');
  if (channel === 'linkedin' && text(linkedin).trim() === '') codes.push('no_linkedin');
  if (channel === 'whatsapp') {
    if (text(phone).trim() === '') codes.push('no_phone');
    else if (!contact.whatsapp_consent) codes.push('no_whatsapp_consent');
  }
  return codes;
}

function textBlockers(db: FakeDb, contact: Row | undefined, draft: Row): string[] {
  const codes: string[] = [];
  const sentence = setting(db, `outreach_optout_${text(draft.language)}`);
  if (!text(draft.content).includes(sentence)) codes.push('missing_opt_out');
  if (contact && lower(recipientCountry(db, contact)) === 'israel') {
    const start = draft.channel === 'email' ? text(draft.subject) : draft.channel === 'whatsapp' ? text(draft.content) : MARK;
    if (!start.trim().startsWith(MARK)) codes.push('missing_mark');
  }
  return codes;
}

function draftBlockers(db: FakeDb, draft: Row, step: 'approve' | 'send', now: string): string[] {
  const contact = db.find('contacts', draft.contact_id);
  const codes = recipientBlockers(db, contact, text(draft.channel), draft.recipient_email, draft.recipient_phone, draft.recipient_linkedin, now);
  return step === 'approve' && contact ? [...codes, ...textBlockers(db, contact, draft)] : codes;
}

function approachBlockers(db: FakeDb, lead: Row, contact: Row, channel: string, now: string): string[] {
  const codes: string[] = [];
  if (lead.status !== 'open') codes.push('lead_not_open');
  const drafts = db.rows('drafts').filter((draft) => draft.contact_id === contact.id && draft.kind === 'first_approach');
  if (drafts.some((draft) => draft.status === 'sent')) codes.push('approach_sent');
  else if (drafts.some((draft) => draft.status === 'pending' || draft.status === 'approved')) codes.push('approach_waiting');
  return [...codes, ...recipientBlockers(db, contact, channel, contact.email, contact.phone, contact.linkedin_url, now)];
}

function withOptOut(db: FakeDb, language: string, content: string): string {
  const sentence = setting(db, `outreach_optout_${language}`);
  return content.includes(sentence) ? content : `${content.trimEnd()}\n\n${sentence}`;
}

function timeline(db: FakeDb, me: string, now: string, row: { company_id: Value; lead_id?: Value; contact_id?: Value; channel?: string; summary: string }): void {
  if (row.company_id === null || row.company_id === undefined) return;
  db.insert('activities', {
    company_id: row.company_id, lead_id: row.lead_id ?? null, contact_id: row.contact_id ?? null, channel: row.channel ?? 'note',
    direction: 'internal', summary: row.summary, occurred_at: now, user_id: me,
  });
  const lead = row.lead_id === null || row.lead_id === undefined ? undefined : db.find('leads', row.lead_id);
  if (lead) db.update('leads', lead, { last_activity_at: now });
}

function queueRow(db: FakeDb, draft: Row, now: string): Row {
  const lead = db.find('leads', draft.lead_id);
  const company = db.find('companies', draft.company_id ?? lead?.company_id);
  const contact = db.find('contacts', draft.contact_id);
  const name = (id: Value) => text(db.find('profiles', id)?.display_name) || null;
  const step = draft.status === 'pending' ? 'approve' : 'send';
  return {
    draft_id: draft.id, kind: draft.kind, channel: draft.channel, status: draft.status, language: draft.language, subject: draft.subject,
    content: draft.content, original_content: draft.original_content, edited: draft.original_content !== null && draft.original_content !== draft.content,
    recipient_email: draft.recipient_email, recipient_phone: draft.recipient_phone, recipient_linkedin: draft.recipient_linkedin,
    created_by: draft.created_by, created_by_name: name(draft.created_by), via_agent: draft.via_agent, created_at: draft.created_at,
    reviewed_by: draft.reviewed_by, reviewed_at: draft.reviewed_at, review_note: draft.review_note, sent_by: draft.sent_by, sent_at: draft.sent_at,
    lead_id: lead?.id ?? null, lead_title: lead?.business_need ?? null, lead_status: lead?.status ?? null, lead_owner_id: lead?.owner_id ?? null,
    lead_owner_name: name(lead?.owner_id), company_id: company?.id ?? null, company_name: company?.name ?? null, contact_id: contact?.id ?? null,
    contact_name: contact?.full_name ?? null, contact_job_title: contact?.job_title ?? null,
    recipient_country: contact ? recipientCountry(db, contact) : null,
    blockers: draft.status === 'pending' || draft.status === 'approved' ? draftBlockers(db, draft, step, now) : [],
  };
}

function followupsDue(db: FakeDb, now: string, ownerId: Value): Row[] {
  const after = Number(setting(db, 'followup_after_days'));
  const max = maxFollowups(db);
  const rows: Row[] = [];
  for (const first of db.rows('drafts').filter((draft) => draft.kind === 'first_approach' && draft.status === 'sent')) {
    const contact = db.find('contacts', first.contact_id);
    if (!contact) continue;
    const lead = db.find('leads', first.lead_id);
    if (ownerId && lead?.owner_id !== ownerId) continue;
    if (lead && (lead.replied_at !== null || lead.status !== 'open')) continue;
    const mine = db.rows('drafts').filter((draft) => draft.contact_id === contact.id);
    if (mine.some((draft) => draft.status === 'pending' || draft.status === 'approved')) continue;
    const followups = mine.filter((draft) => draft.kind === 'approach_followup' && draft.status === 'sent');
    if (followups.length >= max) continue;
    const lastSent = [first, ...followups].map((draft) => text(draft.sent_at)).sort().at(-1) ?? '';
    const due = new Date(Date.parse(lastSent) + after * DAY).toISOString();
    if (due > now) continue;
    const company = db.find('companies', contact.company_id);
    rows.push({
      contact_id: contact.id, contact_name: contact.full_name, company_id: company?.id ?? null, company_name: company?.name ?? null, lead_id: lead?.id ?? null,
      lead_owner_id: lead?.owner_id ?? null, first_approach_id: first.id, channel: first.channel, number: followups.length + 1, max, last_sent_at: lastSent,
      due_at: due, blockers: recipientBlockers(db, contact, text(first.channel), contact.email, contact.phone, contact.linkedin_url, now),
    });
  }
  return rows.sort((a, b) => text(a.due_at).localeCompare(text(b.due_at)));
}

function draftFor(db: FakeDb, id: Value, status: string): Row {
  const draft = db.find('drafts', id);
  if (!draft) return refuse('There is no such draft.');
  if (draft.status !== status) return refuse(`Only a ${status} draft can do this.`);
  return draft;
}

// ---------------------------------------------------------------- leads

function leadFor(db: FakeDb, id: Value): Row {
  return db.find('leads', id) ?? refuse('There is no such lead.');
}

// ---------------------------------------------------------------- templates

const CRITERIA_KEYS = ['target_countries', 'need_types', 'extra_needs', 'accept_rule', 'false_positives', 'employees_min', 'employees_max',
  'revenue_min_usd', 'revenue_max_usd', 'revenue_floor_usd', 'sectors', 'extra_sectors', 'search_terms', 'exclusions', 'proposed_service',
  'service_codes', 'instructions'];

function nameKey(name: string): string {
  return name.toLowerCase().replace(/\b(ltd|inc|llc|bv|gmbh)\b\.?/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function domainOf(website: Value): string | null {
  const value = lower(website);
  if (value === '') return null;
  return value.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] ?? null;
}

// ---------------------------------------------------------------- the functions

export const RPC: Record<string, Handler> = {
  // ----- review
  open_lead_for_review: ({ db, now }, { p_lead_id }) => {
    const lead = leadFor(db, p_lead_id);
    if (lead.opened_at === null) db.update('leads', lead, { opened_at: now });
    return null;
  },
  decide_lead: ({ db, me, now }, { p_lead_id, p_decision, p_reason, p_note, p_defer_until }) => {
    const lead = leadFor(db, p_lead_id);
    if (lead.owner_id === null) refuse('Assign an owner before deciding.');
    const note = text(p_note) || null;
    const base = { decided_at: now, decided_by: me, decision_note: note };
    // The task of the decision this one replaces is closed (trigger decision_closes_its_task, migration 20261224000005).
    const opened = lead.status === 'verify' ? 'Verify: ' : lead.status === 'deferred' ? 'Come back (deferred): ' : null;
    for (const task of opened === null ? [] : db.rows('tasks').filter((row) => row.lead_id === lead.id && row.done !== true && text(row.description).startsWith(opened))) {
      db.update('tasks', task, { done: true });
    }
    if (p_decision === 'accept') {
      db.update('leads', lead, { ...base, status: 'open', stage: 'approach', stage_changed_at: now });
      db.update('companies', db.get('companies', lead.company_id), { outreach_owner_id: lead.owner_id });
    }
    else if (p_decision === 'verify') db.update('leads', lead, { ...base, status: 'verify' });
    else if (p_decision === 'defer') db.update('leads', lead, { ...base, status: 'deferred', defer_until: p_defer_until });
    else if (p_decision === 'reject') {
      db.update('leads', lead, { ...base, status: 'rejected', decision_reason: p_reason });
      const company = db.get('companies', lead.company_id);
      db.insert('exclusions', { kind: 'company', company_id: company.id, name: company.name, name_key: nameKey(text(company.name)),
        domain: domainOf(company.website), reason: `Rejected in review: ${text(p_reason)}`, created_by: me });
    } else refuse(`Unknown decision ${text(p_decision)}`);
    timeline(db, me, now, { company_id: lead.company_id, lead_id: lead.id, summary: `Review: ${text(p_decision)}` });
    return lead;
  },
  // The company's owner follows an accepted lead (trigger company_owner_follows_lead, migration 20261223000001).
  assign_lead: ({ db }, { p_lead_id, p_owner_id }) => {
    const lead = leadFor(db, p_lead_id);
    if (['open', 'won', 'lost'].includes(text(lead.status))) db.update('companies', db.get('companies', lead.company_id), { outreach_owner_id: p_owner_id });
    return db.update('leads', lead, { owner_id: p_owner_id, status: lead.status === 'manual_assignment' ? 'needs_review' : lead.status });
  },

  // ----- the companies board
  // As public.set_tracker_status (migration 20261220000001): the current lead (newest open, else newest, then the higher
  // id), or a lead made by hand; trackerFields of the status; a lead not accepted yet is accepted by the caller; one
  // timeline entry; nothing at all when the status is already the one asked and there is no note.
  set_tracker_status: ({ db, me, now }, { p_company_id, p_status, p_note }) => {
    const status = text(p_status);
    if (!TRACKER_STATUSES.includes(status)) refuse('The status must be one of the board statuses.');
    const note = text(p_note).trim() || null;
    const company = db.find('companies', p_company_id) ?? refuse(`Company ${String(p_company_id)} was not found.`);
    const lost = ['not_interested', 'no_answer', 'not_relevant'].includes(status);
    const stage = status === 'meeting' ? 'meeting' : status === 'proposal' ? 'quote' : lost ? null : 'approach';
    const step = ['not_started', 'invite_sent', 'invite_accepted', 'linkedin_sent', 'email_sent', 'reminder_sent'].includes(status) ? status : null;
    const current = [...db.rows('leads').filter((row) => row.company_id === company.id)].sort((a, b) =>
      ((a.status === 'open') !== (b.status === 'open') ? (a.status === 'open' ? -1 : 1)
        : text(b.created_at).localeCompare(text(a.created_at)) || Number(b.id) - Number(a.id)))[0];
    let previous = 'no_lead';
    let lead: Row;
    if (current === undefined) {
      lead = db.insert('leads', { company_id: company.id, origin: 'manual', status: 'open', stage: stage ?? 'approach', owner_id: company.outreach_owner_id ?? me,
        relationship_role: 'unknown', target_country: 'Unknown', need_type: 'other', business_need: text(company.name), deal_model: 'retainer',
        created_at: now, stage_changed_at: now, last_activity_at: now });
    } else {
      lead = current;
      previous = boardStatus({ status: text(lead.status), stage: (lead.stage as string | null) ?? null,
        close_reason: (lead.close_reason as string | null) ?? null, approach_step: (lead.approach_step as string | null) ?? null });
      if (previous === status && note === null) return lead;
    }
    const accepted = ['open', 'won', 'lost'].includes(text(lead.status));
    const wasLost = lead.status === 'lost';
    const template = lead.search_template_id === null ? undefined : db.find('search_templates', lead.search_template_id);
    lead = db.update('leads', lead, {
      status: lost ? 'lost' : 'open',
      stage: stage ?? lead.stage ?? 'approach',
      approach_step: step ?? lead.approach_step ?? null,
      deal_model: lead.deal_model ?? template?.default_deal_model ?? 'retainer',
      owner_id: lead.owner_id ?? me,
      decision_reason: accepted ? lead.decision_reason : null,
      decided_by: accepted ? lead.decided_by : me,
      decided_at: accepted ? lead.decided_at : now,
      defer_until: accepted ? lead.defer_until : null,
      close_reason: lost ? status : null,
      close_note: lost ? (note ?? lead.close_note ?? null) : null,
      closed_at: !lost ? null : wasLost ? lead.closed_at : now,
    });
    const invited = step === 'invite_sent' && !['meeting', 'proposal', 'invite_accepted', 'linkedin_sent'].includes(previous);
    const messaged = ['linkedin_sent', 'email_sent', 'reminder_sent'].includes(text(step)) && !['meeting', 'proposal'].includes(previous);
    if ((invited || messaged) && previous !== status) {
      const lastOutbound = db.rows('activities').filter((row) => row.lead_id === lead.id && row.direction === 'outbound')
        .sort((a, b) => text(b.occurred_at).localeCompare(text(a.occurred_at)) || Number(b.id) - Number(a.id))[0];
      const channel = step === 'linkedin_sent' || step === 'invite_sent' ? 'linkedin' : step === 'email_sent' ? 'email' : text(lastOutbound?.channel) || 'email';
      const what = step === 'invite_sent' ? 'LinkedIn connection request sent' : step === 'linkedin_sent' ? 'LinkedIn message sent' : step === 'email_sent' ? 'Email sent' : 'Reminder sent';
      db.insert('activities', { company_id: company.id, lead_id: lead.id, channel, direction: 'outbound',
        summary: `${what} (set on the board)${note ? ` – ${note}` : ''}`, occurred_at: now, user_id: me });
      lead = db.update('leads', lead, { last_activity_at: now });
    } else {
      timeline(db, me, now, { company_id: company.id, lead_id: lead.id, summary: `Status set on the board: ${status}${note ? ` – ${note}` : ''}` });
    }
    return db.get('leads', lead.id);
  },

  // ----- the lead flow
  set_lead_step: ({ db, me, now }, { p_lead_id, p_step, p_note }) => {
    const lead = leadFor(db, p_lead_id);
    const step = text(p_step);
    if (['approved', 'meeting', 'quote'].includes(step)) {
      db.update('leads', lead, { status: 'open', stage: step === 'approved' ? 'approach' : step,
        approach_step: step === 'approved' ? 'not_started' : lead.approach_step });
    } else if (step === 'won') db.update('leads', lead, { status: 'won', closed_at: now });
    else if (step === 'review') db.update('leads', lead, { status: 'needs_review', stage: null, decided_at: null });
    else db.update('leads', lead, { status: step });
    timeline(db, me, now, { company_id: lead.company_id, lead_id: lead.id, summary: `Step set to ${step}${p_note ? `: ${text(p_note)}` : ''}` });
    return lead;
  },
  close_lead: ({ db, me, now }, { p_lead_id, p_outcome, p_reason, p_note, p_dont_suggest }) => {
    const lead = leadFor(db, p_lead_id);
    if (lead.status !== 'open') refuse('Only an open lead can be closed.');
    if (p_outcome === 'lost' && !p_reason) refuse('A lost lead needs a reason.');
    db.update('leads', lead, { status: p_outcome, closed_at: now, close_reason: p_outcome === 'lost' ? p_reason : null, close_note: text(p_note) || null });
    if (p_outcome === 'lost' && (p_dont_suggest === true || p_reason === 'not_relevant')) {
      const company = db.get('companies', lead.company_id);
      db.insert('exclusions', { kind: 'company', company_id: company.id, name: company.name, name_key: nameKey(text(company.name)),
        reason: 'Closed as lost', created_by: me });
    }
    timeline(db, me, now, { company_id: lead.company_id, lead_id: lead.id, summary: `Closed as ${text(p_outcome)}` });
    return lead;
  },
  reopen_lead: ({ db, me, now }, { p_lead_id }) => {
    const lead = leadFor(db, p_lead_id);
    db.update('leads', lead, { status: 'open', closed_at: null, close_reason: null, close_note: null });
    timeline(db, me, now, { company_id: lead.company_id, lead_id: lead.id, summary: 'Reopened' });
    return lead;
  },
  record_lead_reply: ({ db }, { p_lead_id, p_replied_at }) => db.update('leads', leadFor(db, p_lead_id), { replied_at: p_replied_at ?? null }),

  // ----- people
  check_contact_role: ({ db, me, now }, { p_contact_id, p_source }) => {
    const contact = db.find('contacts', p_contact_id) ?? refuse('There is no such contact.');
    if (text(p_source).trim() === '') refuse('A role check needs a source.');
    return db.update('contacts', contact, { verified: true, verified_at: now, verified_by: me, verified_source: p_source });
  },
  opt_out_contact: ({ db, me, now }, { p_contact_id, p_reason }) => {
    const contact = db.find('contacts', p_contact_id) ?? refuse('There is no such contact.');
    db.update('contacts', contact, { opted_out_at: now });
    if (contact.email) db.insert('exclusions', { kind: 'email', value: lower(contact.email), contact_id: contact.id, reason: p_reason, created_by: me });
    for (const draft of db.rows('drafts').filter((item) => item.contact_id === contact.id && item.status === 'pending')) {
      db.update('drafts', draft, { status: 'rejected', review_note: 'Opted out', reviewed_by: me, reviewed_at: now });
    }
    return contact;
  },

  // ----- outreach
  outreach_settings: ({ db }) => outreachSettings(db),
  save_outreach_settings: ({ db }, { p_settings }) => {
    const changes = (p_settings ?? {}) as Row;
    const keys: Record<string, string> = { cleared_countries: 'outreach_cleared_countries', opt_out_he: 'outreach_optout_he', opt_out_en: 'outreach_optout_en' };
    for (const [key, value] of Object.entries(changes)) {
      if (key === 'max_followups' && (Number(value) < 1 || Number(value) > 3)) refuse('max_followups must be between 1 and 3.');
      setSetting(db, keys[key] ?? key, Array.isArray(value) ? JSON.stringify(value) : String(value));
    }
    return outreachSettings(db);
  },
  outreach_queue: ({ db, now }, { p_statuses, p_limit }) => {
    const statuses = (p_statuses as string[] | undefined) ?? ['pending', 'approved'];
    return db.rows('drafts').filter((draft) => statuses.includes(text(draft.status)))
      .sort((a, b) => text(b.created_at).localeCompare(text(a.created_at)) || Number(b.id) - Number(a.id))
      .slice(0, Number(p_limit ?? 300)).map((draft) => queueRow(db, draft, now));
  },
  followups_due: ({ db, now }, { p_owner_id }) => followupsDue(db, now, p_owner_id),
  first_approach_options: ({ db, now }, { p_lead_id }) => {
    const lead = leadFor(db, p_lead_id);
    const people = db.rows('contacts').filter((contact) => contact.company_id === lead.company_id && contact.status === 'confirmed')
      .sort((a, b) => Number(b.verified) - Number(a.verified) || text(a.full_name).localeCompare(text(b.full_name)));
    return people.flatMap((contact) => ['email', 'linkedin', 'whatsapp'].map((channel) => ({
      contact_id: contact.id, full_name: contact.full_name, job_title: contact.job_title, recipient_country: recipientCountry(db, contact), channel,
      blockers: approachBlockers(db, lead, contact, channel, now),
    })));
  },
  create_draft: ({ db, me, now }, { p_draft }) => {
    const input = (p_draft ?? {}) as Row;
    const contact = db.find('contacts', input.contact_id);
    const lead = input.lead_id ? db.find('leads', input.lead_id) : undefined;
    const kind = text(input.kind);
    let channel = text(input.channel);
    if (kind === 'approach_followup') {
      const first = db.rows('drafts').find((draft) => draft.contact_id === input.contact_id && draft.kind === 'first_approach' && draft.status === 'sent');
      if (!first) blocked(['no_first_approach']);
      channel = text(first?.channel);
    }
    if (lead && contact && kind === 'first_approach') {
      const codes = approachBlockers(db, lead, contact, channel, now).filter((code) => code !== 'role_unchecked');
      if (codes.length > 0) blocked(codes);
    }
    const language = text(input.language) || 'en';
    const content = withOptOut(db, language, text(input.content));
    let subject = channel === 'email' ? (text(input.subject) || null) : null;
    if (subject !== null && contact && lower(recipientCountry(db, contact)) === 'israel' && !subject.startsWith(MARK)) subject = `${MARK}: ${subject}`;
    return db.insert('drafts', {
      kind, channel, status: 'pending', language, subject, content, lead_id: lead?.id ?? null, company_id: contact?.company_id ?? lead?.company_id ?? null,
      contact_id: contact?.id ?? null, created_by: me, created_at: now, recipient_email: channel === 'email' ? contact?.email ?? null : null,
      recipient_phone: channel === 'whatsapp' ? contact?.phone ?? null : null, recipient_linkedin: channel === 'linkedin' ? contact?.linkedin_url ?? null : null,
    });
  },
  update_draft: ({ db }, { p_draft_id, p_subject, p_content }) => {
    const draft = draftFor(db, p_draft_id, 'pending');
    return db.update('drafts', draft, {
      original_content: draft.original_content ?? draft.content,
      ...(p_subject === undefined ? {} : { subject: p_subject }), ...(p_content === undefined ? {} : { content: p_content }),
    });
  },
  approve_draft: ({ db, me, now }, { p_draft_id, p_note }) => {
    const draft = draftFor(db, p_draft_id, 'pending');
    const codes = draftBlockers(db, draft, 'approve', now);
    if (codes.length > 0) blocked(codes);
    return db.update('drafts', draft, { status: 'approved', reviewed_by: me, reviewed_at: now, review_note: text(p_note) || null });
  },
  reject_draft: ({ db, me, now }, { p_draft_id, p_note }) => {
    const draft = draftFor(db, p_draft_id, 'pending');
    if (text(p_note).trim() === '') refuse('Rejecting a draft needs a note.');
    return db.update('drafts', draft, { status: 'rejected', reviewed_by: me, reviewed_at: now, review_note: p_note });
  },
  mark_draft_sent: ({ db, me, now }, { p_draft_id, p_sent_at }) => {
    const draft = draftFor(db, p_draft_id, 'approved');
    const codes = draftBlockers(db, draft, 'send', now);
    if (codes.length > 0) blocked(codes);
    const sentAt = text(p_sent_at) || now;
    db.update('drafts', draft, { status: 'sent', sent_by: me, sent_at: sentAt });
    // A sent draft moves the approach step (trigger draft_moves_approach, migration 20261223000001).
    const lead = draft.lead_id === null ? undefined : db.find('leads', draft.lead_id);
    const step = draft.kind === 'approach_followup' ? 'reminder_sent' : draft.channel === 'linkedin' ? 'linkedin_sent' : 'email_sent';
    if (lead?.status === 'open' && lead.stage === 'approach' && (step === 'reminder_sent' || lead.approach_step !== 'reminder_sent')) {
      db.update('leads', lead, { approach_step: step });
    }
    timeline(db, me, now, { company_id: draft.company_id, lead_id: draft.lead_id, contact_id: draft.contact_id, channel: text(draft.channel),
      summary: `${draft.kind === 'first_approach' ? 'First approach' : 'Follow-up'} sent: ${text(draft.subject) || text(draft.content).slice(0, 60)}` });
    return draft;
  },
  log_sent_message: ({ db, me, now }, { p_contact_id, p_sent_at }) => {
    const first = db.rows('drafts').find((draft) => draft.contact_id === p_contact_id && draft.kind === 'first_approach' && draft.status === 'sent');
    if (!first) return blocked(['no_first_approach']);
    return db.insert('drafts', { ...first, id: undefined, kind: 'approach_followup', status: 'sent', sent_at: text(p_sent_at) || now, sent_by: me,
      created_by: me, created_at: now, content: '(sent outside the CRM)' });
  },
  add_do_not_contact: ({ db, me }, { p_kind, p_value, p_reason }) => {
    const value = p_kind === 'phone' ? text(p_value).replace(/\D/g, '') : lower(p_value);
    if (value === '') refuse('A value is needed.');
    if (db.rows('exclusions').some((entry) => entry.kind === p_kind && entry.value === value)) refuse('This address is already on the do-not-contact list.');
    return db.insert('exclusions', { kind: p_kind, value, reason: text(p_reason) || null, created_by: me });
  },
  remove_do_not_contact: ({ db }, { p_id }) => {
    const entry = db.find('exclusions', p_id) ?? refuse('There is no such entry.');
    db.remove('exclusions', entry);
    return entry;
  },
  save_message_template: ({ db, now }, { p_kind, p_language, p_name, p_subject, p_body }) => {
    const row = db.rows('message_templates').find((item) => item.kind === p_kind && item.language === p_language);
    const changes = { name: p_name, subject: p_subject, body: p_body, updated_at: now };
    return row ? db.update('message_templates', row, changes) : db.insert('message_templates', { kind: p_kind, language: p_language, ...changes });
  },

  // ----- meetings
  schedule_meeting: ({ db, me, now }, args) => {
    const lead = args.p_lead_id ? leadFor(db, args.p_lead_id) : undefined;
    const contactIds = (args.p_contact_ids as number[] | undefined) ?? [];
    const meeting = db.insert('meetings', {
      title: args.p_title, scheduled_at: args.p_scheduled_at, duration_minutes: args.p_duration_minutes ?? 60, location: text(args.p_location) || null,
      lead_id: lead?.id ?? null, company_id: lead?.company_id ?? args.p_company_id ?? null, contact_id: contactIds[0] ?? null,
      attendee_contact_ids: contactIds, attendee_person_ids: args.p_person_ids ?? [], organizer_id: me, status: 'scheduled', kind: args.p_kind ?? null, created_at: now,
    });
    // The preparation follows the card (R-CALL-07).
    const waiting = db.rows('call_preps').findLast((prep) => prep.company_id === meeting.company_id && !prep.summarised_at && !prep.meeting_id);
    if (waiting) db.update('call_preps', waiting, { meeting_id: meeting.id });
    if (lead && lead.stage === 'approach') db.update('leads', lead, { stage: 'meeting' });
    timeline(db, me, now, { company_id: meeting.company_id, lead_id: meeting.lead_id, channel: 'meeting', summary: `Meeting scheduled: ${text(args.p_title)}` });
    return meeting;
  },
  change_meeting: ({ db }, args) => {
    const meeting = db.find('meetings', args.p_meeting_id) ?? refuse('There is no such meeting.');
    const contactIds = (args.p_contact_ids as number[] | undefined) ?? [];
    return db.update('meetings', meeting, { title: args.p_title, scheduled_at: args.p_scheduled_at, duration_minutes: args.p_duration_minutes, kind: args.p_kind ?? meeting.kind ?? null,
      location: text(args.p_location) || null, contact_id: contactIds[0] ?? null, attendee_contact_ids: contactIds, attendee_person_ids: args.p_person_ids ?? [] });
  },
  cancel_meeting: ({ db }, { p_meeting_id, p_reason }) => {
    const meeting = db.find('meetings', p_meeting_id) ?? refuse('There is no such meeting.');
    return db.update('meetings', meeting, { status: 'cancelled', cancel_reason: text(p_reason) || null });
  },
  complete_meeting: ({ db, me, now }, { p_meeting_id, p_summary, p_decisions, p_tasks, p_stage }) => {
    const meeting = db.find('meetings', p_meeting_id) ?? refuse('There is no such meeting.');
    if (meeting.status !== 'scheduled') refuse('Only a scheduled meeting can be summarised.');
    if (text(p_summary).trim() === '') refuse('A summary is needed.');
    db.update('meetings', meeting, { status: 'done', summary: p_summary, decisions: text(p_decisions) || null });
    for (const prep of db.rows('call_preps').filter((row) => row.meeting_id === meeting.id && !row.summarised_at)) db.update('call_preps', prep, { summarised_at: now });
    for (const task of (p_tasks as Row[] | undefined) ?? []) {
      db.insert('tasks', { ...task, company_id: meeting.company_id, lead_id: meeting.lead_id, meeting_id: meeting.id, done: false, created_at: now });
    }
    const lead = meeting.lead_id ? db.find('leads', meeting.lead_id) : undefined;
    if (lead && p_stage) db.update('leads', lead, { stage: p_stage });
    timeline(db, me, now, { company_id: meeting.company_id, lead_id: meeting.lead_id, channel: 'meeting', summary: `${text(meeting.title)}: ${text(p_summary)}` });
    return meeting;
  },

  complete_tasks: ({ db }, { p_ids }) => {
    const ids = [...new Set((p_ids as number[] | undefined) ?? [])];
    if (ids.length === 0 || ids.length > 500) throw new RpcError(400, '22023', 'Choose 1 to 500 tasks.');
    const tasks = ids.map((id) => db.find('tasks', id));
    if (tasks.some((task) => task === undefined)) throw new RpcError(404, 'P0002', 'Some of the chosen tasks were not found; nothing was changed.');
    for (const task of tasks) if (task && task.done !== true) db.update('tasks', task, { done: true });
    return ids.length;
  },
  set_trigger_live: ({ db, now }, { p_lead_id, p_live }) => {
    const lead = leadFor(db, p_lead_id);
    if (!['job_posting', 'distributor_search'].includes(text(lead.trigger_kind))) throw new RpcError(400, '23514', 'Only a job posting or a distributor search can be checked as live.');
    return db.update('leads', lead, { trigger_live: p_live, trigger_checked_at: now });
  },

  // ----- search templates
  save_search_template: ({ db, me, now }, { p_template_id, p_template, p_criteria, p_change_note }) => {
    const changes = { ...((p_template ?? {}) as Row) };
    let template: Row;
    if (p_template_id === null || p_template_id === undefined) {
      if (db.rows('search_templates').some((item) => item.code === changes.code)) refuse(`A template with the code ${text(changes.code)} exists already.`);
      template = db.insert('search_templates', { status: 'paused', ...changes, created_at: now });
    } else {
      template = db.find('search_templates', p_template_id) ?? refuse('There is no such template.');
      if (Object.keys(changes).length > 0) db.update('search_templates', template, changes);
    }
    if (p_criteria) {
      const versions = db.rows('search_template_versions').filter((version) => version.search_template_id === template.id);
      const next = versions.reduce((most, version) => Math.max(most, Number(version.version)), 0) + 1;
      const note = next === 1 ? 'Initial version' : text(p_change_note).trim();
      if (note === '') refuse('A new version needs a change note.');
      const criteria = p_criteria as Row;
      const version = db.insert('search_template_versions', {
        ...Object.fromEntries(CRITERIA_KEYS.filter((key) => key in criteria).map((key) => [key, criteria[key]])),
        search_template_id: template.id, version: next, change_note: note, created_by: me, created_at: now,
      });
      db.update('search_templates', template, { current_version_id: version.id });
    }
    return template;
  },
  set_search_template_status: ({ db }, { p_template_id, p_status }) => {
    const template = db.find('search_templates', p_template_id) ?? refuse('There is no such template.');
    if (p_status === 'active' && template.owner_id === null) refuse('An active template needs an owner.');
    return db.update('search_templates', template, { status: p_status });
  },

  // ----- lists
  import_watch_list: ({ db, me, now }, { p_name, p_source_url, p_source_note, p_rows }) => {
    const list = db.insert('watch_lists', { name: p_name, source_url: p_source_url ?? null, source_note: p_source_note ?? null, created_by: me, created_at: now });
    const result = addRows(db, Number(list.id), (p_rows as Row[] | undefined) ?? [], now);
    return { watch_list_id: list.id, ...result };
  },
  add_watch_list_rows: ({ db, now }, { p_watch_list_id, p_rows }) => addRows(db, Number(p_watch_list_id), (p_rows as Row[] | undefined) ?? [], now),
  send_watch_list_entries_to_review: ({ db, now }, { p_watch_list_id, p_entry_ids, p_template_id }) => {
    const created: Row[] = [];
    const existing: Row[] = [];
    const skipped: Row[] = [];
    for (const id of (p_entry_ids as number[] | undefined) ?? []) {
      const entry = db.find('watch_list_entries', id);
      if (!entry || entry.watch_list_id !== p_watch_list_id) continue;
      if (entry.lead_id !== null) {
        existing.push({ entry_id: entry.id, lead_id: entry.lead_id });
        continue;
      }
      const excluded = db.rows('exclusions').some((item) => item.kind === 'company' && item.name_key === entry.name_key);
      if (excluded) {
        skipped.push({ entry_id: entry.id, name: entry.name, reason: 'excluded' });
        continue;
      }
      const company = db.insert('companies', { name: entry.name, website: entry.website, country: text(entry.country) || 'Israel', origin: 'research',
        name_keys: [entry.name_key], created_at: now });
      const lead = db.insert('leads', { company_id: company.id, origin: 'watch_list', status: 'needs_review', business_need: `Check ${text(entry.name)}`,
        target_country: 'India', search_template_id: p_template_id ?? null, owner_id: null, created_at: now });
      db.update('watch_list_entries', entry, { lead_id: lead.id });
      created.push({ entry_id: entry.id, lead_id: lead.id });
    }
    return { created, existing, skipped };
  },
  exclude_company: ({ db, me, now }, { p_name, p_website, p_category, p_reason, p_company_id }) => {
    const key = nameKey(text(p_name));
    if (db.rows('exclusions').some((item) => item.kind === 'company' && item.name_key === key)) refuse('This company is already excluded.');
    return db.insert('exclusions', { kind: 'company', name: p_name, name_key: key, domain: domainOf(p_website), category: p_category ?? null,
      reason: p_reason ?? null, company_id: p_company_id ?? null, created_by: me, created_at: now });
  },
  remove_exclusion: ({ db }, { p_id }) => {
    const entry = db.find('exclusions', p_id) ?? refuse('There is no such entry.');
    db.remove('exclusions', entry);
    return null;
  },
  replace_shepha_list: ({ db, me, now }, { p_rows }) => {
    for (const entry of db.rows('exclusions').filter((item) => item.kind === 'shepha')) db.remove('exclusions', entry);
    const rows = (p_rows as Row[] | undefined) ?? [];
    for (const row of rows) {
      db.insert('exclusions', { kind: 'shepha', name: row.name, name_key: nameKey(text(row.name)), registry_number: row.registry_number ?? null, created_by: me, created_at: now });
    }
    return rows.length;
  },

  // ----- reports
  research_metrics: ({ db }) => db.rows('search_templates').map((template) => {
    const leads = db.rows('leads').filter((lead) => lead.search_template_id === template.id);
    const reviewed = leads.filter((lead) => lead.decided_at !== null);
    const accepted = reviewed.filter((lead) => ['open', 'won', 'lost'].includes(text(lead.status))).length;
    const rejected = reviewed.filter((lead) => lead.status === 'rejected');
    const sessions = db.rows('search_sessions').filter((session) => session.search_template_id === template.id);
    const sum = (key: string) => sessions.reduce((total, session) => total + Number(session[key] ?? 0), 0);
    const reasons: Record<string, number> = {};
    for (const lead of rejected) reasons[text(lead.decision_reason)] = (reasons[text(lead.decision_reason)] ?? 0) + 1;
    return {
      search_template_id: template.id, code: template.code, name: template.name, owner_id: template.owner_id, sessions: sessions.length,
      companies_checked: sum('companies_checked'), candidates_found: sum('candidates_found'), leads_created: leads.length, duplicates: sum('duplicates'),
      filtered: sum('filtered'), skip_reasons: { no_israeli_connection: 2, below_minimum_size: 1 }, reviewed: reviewed.length, accepted,
      rejected: rejected.length, verify: leads.filter((lead) => lead.status === 'verify').length, deferred: leads.filter((lead) => lead.status === 'deferred').length,
      acceptance_rate: reviewed.length === 0 ? null : accepted / reviewed.length, wrong_market: 0, reject_reasons: reasons, avg_review_seconds: 95,
      median_review_seconds: 80, review_by_version: [{ version: 1, reviewed: reviewed.length, avg_review_seconds: 95 }],
      pending: leads.filter((lead) => lead.status === 'needs_review').length, contacts_decided: 3, contacts_wrong: 1,
    };
  }),
  outreach_report: ({ db }, args) => {
    const owners = db.rows('profiles');
    return owners.map((owner) => {
      const ofKind = new Set(db.rows('companies').filter((company) => args.p_kind === undefined || company.kind === args.p_kind).map((company) => company.id));
      const leads = db.rows('leads').filter((lead) => lead.owner_id === owner.id && ofKind.has(lead.company_id));
      const drafts = db.rows('drafts').filter((draft) => leads.some((lead) => lead.id === draft.lead_id));
      const sent = drafts.filter((draft) => draft.status === 'sent');
      // A funnel: meetings and clients count among the leads that were written to.
      const approachedIds = new Set(sent.map((draft) => draft.lead_id));
      const approached = approachedIds.size;
      const replied = leads.filter((lead) => lead.replied_at !== null).length;
      return {
        owner_id: owner.id, owner_name: owner.display_name, search_template_id: null, template_code: null, approached, messages_sent: sent.length,
        first_approaches_sent: sent.filter((draft) => draft.kind === 'first_approach').length,
        followups_sent: sent.filter((draft) => draft.kind === 'approach_followup').length,
        sent_email: sent.filter((draft) => draft.channel === 'email').length, sent_linkedin: sent.filter((draft) => draft.channel === 'linkedin').length,
        sent_whatsapp: sent.filter((draft) => draft.channel === 'whatsapp').length, replied,
        meetings: new Set(db.rows('meetings').filter((meeting) => approachedIds.has(meeting.lead_id)).map((meeting) => meeting.lead_id)).size, positive: replied, negative: 0,
        no_answer: Math.max(0, approached - replied), waiting: Math.max(0, approached - replied), won: leads.filter((lead) => approachedIds.has(lead.id) && lead.status === 'won').length,
        close_reasons: {}, response_rate: approached === 0 ? null : Math.round((replied / approached) * 100),
        drafts_waiting: drafts.filter((draft) => draft.status === 'pending').length, drafts_rejected: drafts.filter((draft) => draft.status === 'rejected').length,
      };
    }).filter((row) => row.approached > 0 || row.drafts_waiting > 0);
  },
};

function addRows(db: FakeDb, listId: number, rows: readonly Row[], now: string): { added: number; skipped: number } {
  let added = 0;
  let skipped = 0;
  for (const row of rows) {
    const key = nameKey(text(row.name));
    const domain = domainOf(row.website);
    const entries = db.rows('watch_list_entries').filter((entry) => entry.watch_list_id === listId);
    if (key === '' || entries.some((entry) => entry.name_key === key || (domain !== null && entry.domain === domain))) {
      skipped += 1;
      continue;
    }
    db.insert('watch_list_entries', { watch_list_id: listId, name: text(row.name).trim(), name_key: key, website: row.website ?? null, domain,
      country: row.country ?? null, notes: row.notes ?? null, card_data: row.card_data ?? null, checks: {}, created_at: now });
    added += 1;
  }
  return { added, skipped };
}

