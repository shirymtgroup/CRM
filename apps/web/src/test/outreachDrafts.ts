// Outreach rows as the database functions return them (outreach_queue, followups_due, first_approach_options,
// outreach_settings), and a fake rpc that answers per function name.

import { fakeSupabase } from './fakeSupabase.ts';

export const SETTINGS = {
  company_name: 'YMT Group', stale_days: 30, max_followups: 2, followup_after_days: 7, cleared_countries: ['Israel', 'India'],
  opt_out_he: 'להסרה השיבו "הסר".', opt_out_en: 'Reply STOP to stop these messages.',
};

export function queueRow(extra: Record<string, unknown> = {}) {
  return {
    draft_id: 31, kind: 'first_approach', channel: 'email', status: 'pending', language: 'en', subject: 'Water treatment in India',
    content: 'Dear Noa,\nWe help Israeli water companies reach India.\n\nReply STOP to stop these messages.', original_content: null, edited: false,
    recipient_email: 'noa@aquapure.example', recipient_phone: null, recipient_linkedin: null, created_by: 'u1', created_by_name: 'Shir', via_agent: false,
    created_at: '2026-12-09T08:00:00+00:00', reviewed_by: null, reviewed_at: null, review_note: null, sent_by: null, sent_at: null,
    lead_id: 12, lead_title: 'AquaPure – India', lead_status: 'open', lead_owner_id: 'u1', lead_owner_name: 'Shir', company_id: 7, company_name: 'AquaPure Systems',
    contact_id: 70, contact_name: 'Noa Levi', contact_job_title: 'CEO', recipient_country: 'India', blockers: [],
    ...extra,
  };
}

export function followupRow(extra: Record<string, unknown> = {}) {
  return {
    contact_id: 71, contact_name: 'Dan Cohen', company_id: 8, company_name: 'Galil Foods', lead_id: 13, lead_owner_id: 'u1', first_approach_id: 40,
    channel: 'email', number: 1, max: 2, last_sent_at: '2026-12-01T08:00:00+00:00', due_at: '2026-12-08T08:00:00+00:00', blockers: [],
    ...extra,
  };
}

export function optionRow(extra: Record<string, unknown> = {}) {
  return { contact_id: 70, full_name: 'Noa Levi', job_title: 'CEO', recipient_country: 'India', channel: 'email', blockers: [], ...extra };
}

type RpcAnswer = { data: unknown; error: null | { message: string; code?: string; details?: string } };

/** Makes supabase.rpc answer per function; a function that was not listed answers with an error. */
export function answerRpc(answers: Record<string, RpcAnswer | ((args: Record<string, unknown>) => RpcAnswer)>) {
  fakeSupabase.rpc.mockImplementation((name: string, args: Record<string, unknown> = {}) => {
    const answer = answers[name];
    if (answer === undefined) return Promise.resolve({ data: null, error: { message: `No fake answer for ${name}` } });
    return Promise.resolve(typeof answer === 'function' ? answer(args) : answer);
  });
}

export const rpcOk = (data: unknown): RpcAnswer => ({ data, error: null });
/** A refusal of an outreach gate: code 23514, the first blocker's text as the message, the codes in DETAIL. */
export const refused = (message: string, codes: string): RpcAnswer => ({ data: null, error: { message, code: '23514', details: codes } });
