// The lead-flow board: every lead that is in the flow, with where it stands and its next action.
// Two requests, sent together: the leads with everything a flow is derived from, and the follow-up settings.
// The flow itself is computed here by `leadFlowFor` (@ymt/domain); nothing of it is stored.

import { queryOptions } from '@tanstack/react-query';
import {
  companyKindOf,
  CLOSE_REASONS, DRAFT_KINDS, DRAFT_STATUSES, LEAD_STAGES, LEAD_STATUSES, MAX_FOLLOWUPS_HARD_LIMIT, MEETING_STATUSES, NEEDS_YOU_ACTIONS,
  boardStatus, leadFlowFor,
} from '@ymt/domain';
import type { LeadFlowAction, LeadFlowInput } from '@ymt/domain';
import { createTask, setTaskDueDate } from '@/features/tasks/index.ts';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap } from '@/shared/supabase/index.ts';
import type {
  FlowBoardRow, FlowContact, FlowLastAction, FlowNextTask, FollowupSettings, LeadFlowBoardArgs, LeadFlowBoardCard,
} from './types.ts';

export const FLOW_BOARD_LIMIT = 500;
export const DEFAULT_FOLLOWUP_SETTINGS: FollowupSettings = { max_followups: MAX_FOLLOWUPS_HARD_LIMIT, followup_after_days: 7 };

const FOLLOWUP_SETTING_KEYS = ['max_followups', 'followup_after_days'];

const BOARD_COLUMNS = `id, company_id, status, stage, owner_id, created_at, decided_at, replied_at, stage_changed_at, closed_at, close_reason,
  close_note, approach_step, target_country, need_type, business_need, deal_model, expected_value_usd,
  owner:profiles!leads_owner_id_fkey(display_name),
  company:companies(id, name, kind, general_email, general_phone,
    contacts(id, full_name, job_title, email, phone, linkedin_url, verified, opted_out_at, status),
    meetings(id, status, scheduled_at, created_at, lead_id, kind),
    tasks(id, description, due_date, done),
    outbound:activities(occurred_at, channel),
    excluded:exclusions(id)),
  drafts(id, kind, status, channel, contact_id, created_at, sent_at)`;

// ---------------------------------------------------------------- pure: rows -> board cards

/** The value when it is one of the allowed ones, else the fallback. Columns are text in the generated types. */
function oneOf<Value extends string, Fallback>(allowed: readonly Value[], value: string | null, fallback: Fallback): Value | Fallback {
  return allowed.find((item) => item === value) ?? fallback;
}

/**
 * A date-time in the one form `leadFlowFor` compares as text (UTC, milliseconds, "Z"). The database answers with
 * "+00:00" and up to six decimals, which does not sort correctly against `Date.toISOString()`.
 */
function iso(value: string): string {
  return new Date(value).toISOString();
}

const isoOrNull = (value: string | null): string | null => (value === null ? null : iso(value));

/** The follow-up limits from the `settings` rows. A missing or unusable value falls back to the default; the limit never passes 3. */
export function followupSettings(rows: readonly { key: string; value: string }[]): FollowupSettings {
  const read = (key: keyof FollowupSettings): number => {
    const stored = rows.find((row) => row.key === key);
    const value = stored && stored.value.trim() !== '' ? Number(stored.value) : Number.NaN;
    return Number.isInteger(value) && value >= 0 ? value : DEFAULT_FOLLOWUP_SETTINGS[key];
  };
  return { max_followups: Math.min(read('max_followups'), MAX_FOLLOWUPS_HARD_LIMIT), followup_after_days: read('followup_after_days') };
}

/** The company's latest message out, whoever recorded it: sent from the CRM, set on the companies board or imported. */
function lastOutbound(row: FlowBoardRow): { at: string; channel: string } | null {
  return row.company.outbound.map((entry) => ({ at: iso(entry.occurred_at), channel: entry.channel }))
    .reduce<{ at: string; channel: string } | null>((best, entry) => (best === null || entry.at > best.at ? entry : best), null);
}

/** What `leadFlowFor` needs to know about one lead, taken from the row the board query reads. */
export function flowInputFor(row: FlowBoardRow, settings: FollowupSettings, now: Date = new Date()): LeadFlowInput {
  const confirmed = row.company.contacts.filter((person) => person.status === 'confirmed');
  return {
    lead: {
      id: row.id,
      status: oneOf(LEAD_STATUSES, row.status, 'needs_review'),
      stage: oneOf(LEAD_STAGES, row.stage, null),
      created_at: iso(row.created_at),
      decided_at: isoOrNull(row.decided_at),
      replied_at: isoOrNull(row.replied_at),
      stage_changed_at: isoOrNull(row.stage_changed_at),
      closed_at: isoOrNull(row.closed_at),
      close_reason: oneOf(CLOSE_REASONS, row.close_reason, null),
      close_note: row.close_note,
      approach_step: row.approach_step,
    },
    last_outbound_at: lastOutbound(row)?.at ?? null,
    drafts: row.drafts.flatMap((draft) => {
      const kind = oneOf(DRAFT_KINDS, draft.kind, null);
      const status = oneOf(DRAFT_STATUSES, draft.status, null);
      if (kind === null || status === null) return [];
      return [{ id: draft.id, kind, status, contact_id: draft.contact_id, created_at: iso(draft.created_at), sent_at: isoOrNull(draft.sent_at) }];
    }),
    meetings: row.company.meetings.map((meeting) => ({
      id: meeting.id,
      status: oneOf(MEETING_STATUSES, meeting.status, 'scheduled'),
      scheduled_at: iso(meeting.scheduled_at),
      created_at: iso(meeting.created_at),
      lead_id: meeting.lead_id,
    })),
    contacts: confirmed.map(({ opted_out_at, email, linkedin_url, phone }) => ({ opted_out_at, email, linkedin_url, phone })),
    openSuggestions: row.company.contacts.filter((person) => person.status === 'suggested')
      .map(({ email, linkedin_url }) => ({ email, linkedin_url })),
    company: { general_email: row.company.general_email, general_phone: row.company.general_phone },
    settings,
    now,
  };
}

/** Rule R-EXC-05: a lead of an excluded company is hidden, unless it is closed (it then still shows under Closed). */
export function isHiddenAsExcluded(row: Pick<FlowBoardRow, 'status'> & { company: Pick<FlowBoardRow['company'], 'excluded'> }): boolean {
  const closed = row.status === 'won' || row.status === 'lost';
  return row.company.excluded.length > 0 && !closed;
}

function mainContact(contacts: FlowBoardRow['company']['contacts']): FlowContact | null {
  const [first] = contacts.filter((contact) => contact.status === 'confirmed' && contact.opted_out_at === null)
    .sort((a, b) => Number(b.verified) - Number(a.verified) || a.id - b.id);
  if (first === undefined) return null;
  const { id, full_name, job_title, email, phone, linkedin_url } = first;
  return { id, full_name, job_title, email, phone, linkedin_url };
}

function nextTask(tasks: FlowBoardRow['company']['tasks']): FlowNextTask | null {
  const [first] = tasks.filter((task) => !task.done).sort((a, b) => {
    if (a.due_date === b.due_date) return a.id - b.id;
    if (a.due_date === null) return 1;
    if (b.due_date === null) return -1;
    return a.due_date < b.due_date ? -1 : 1;
  });
  return first === undefined ? null : { id: first.id, description: first.description, due_date: first.due_date };
}

/** Steps at which the last thing that went out on LinkedIn was a connection request, not a message. */
const INVITE_STEPS: readonly string[] = ['invite_sent', 'invite_accepted'];

function lastAction(row: FlowBoardRow, now: Date): FlowLastAction | null {
  const until = now.toISOString();
  const outbound = lastOutbound(row);
  const invited = outbound?.channel === 'linkedin' && INVITE_STEPS.includes(row.approach_step ?? '');
  const actions: FlowLastAction[] = [
    ...row.drafts.flatMap((draft): FlowLastAction[] => (
      draft.status === 'sent' && draft.sent_at !== null ? [{ type: 'sent', channel: draft.channel, at: iso(draft.sent_at) }] : [])),
    ...(outbound === null ? [] : [{ type: invited ? 'invite' as const : 'sent' as const, channel: outbound.channel, at: outbound.at }]),
    ...(row.replied_at === null ? [] : [{ type: 'reply' as const, channel: null, at: iso(row.replied_at) }]),
    ...row.company.meetings.filter((meeting) => meeting.status !== 'cancelled')
      .map((meeting): FlowLastAction => ({ type: 'meeting', channel: null, at: iso(meeting.scheduled_at) }))
      .filter((meeting) => meeting.at <= until),
  ];
  return actions.reduce<FlowLastAction | null>((latest, action) => (latest === null || action.at > latest.at ? action : latest), null);
}

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** Where one lead stands, from its row, or null when it left the flow (rejected or deferred, rule R-FLOW-01). */
export function flowCardFor(row: FlowBoardRow, settings: FollowupSettings, now: Date = new Date()): LeadFlowBoardCard | null {
  const flow = leadFlowFor(flowInputFor(row, settings, now));
  if (flow === null) return null;
  const task = nextTask(row.company.tasks);
  return {
    id: row.id,
    company_id: row.company_id,
    company_name: row.company.name,
    company_kind: companyKindOf(row.company.kind),
    status: oneOf(LEAD_STATUSES, row.status, 'needs_review'),
    stage: oneOf(LEAD_STAGES, row.stage, null),
    business_need: row.business_need,
    deal_model: row.deal_model,
    expected_value_usd: row.expected_value_usd,
    owner_id: row.owner_id,
    owner_name: row.owner?.display_name ?? null,
    target_country: row.target_country,
    need_type: row.need_type,
    created_at: row.created_at,
    replied_at: row.replied_at,
    board_status: boardStatus(row),
    flow,
    meeting_kind: row.company.meetings.find((meeting) => meeting.id === flow.next.meeting_id)?.kind ?? null,
    contact: mainContact(row.company.contacts),
    last_action: lastAction(row, now),
    next_task: task,
    next_date: task?.due_date ?? textOrNull(flow.next.due_at) ?? textOrNull(flow.next.at),
  };
}

/** One board card from one row, or null when the lead is not on the board: out of the flow, or its company is excluded (rule R-EXC-05). */
export function boardCardFor(row: FlowBoardRow, settings: FollowupSettings, now: Date = new Date()): LeadFlowBoardCard | null {
  return isHiddenAsExcluded(row) ? null : flowCardFor(row, settings, now);
}

/** The board: the rows that are in the flow, in the order they were read (newest first). */
export function assembleBoard(rows: readonly FlowBoardRow[], settings: FollowupSettings, now: Date = new Date()): LeadFlowBoardCard[] {
  return rows.flatMap((row) => boardCardFor(row, settings, now) ?? []);
}

/** Whether the lead's next action waits on its owner (rule R-FLOW-13). */
export function needsYou(card: Pick<LeadFlowBoardCard, 'flow'>): boolean {
  const waiting: readonly LeadFlowAction[] = NEEDS_YOU_ACTIONS;
  return waiting.includes(card.flow.next.kind);
}

// ---------------------------------------------------------------- reading

/** The leads with everything their flow is derived from. */
const flowRows = () => supabase.from('leads').select(BOARD_COLUMNS)
  .eq('company.tasks.done', false)
  .eq('company.outbound.direction', 'outbound')
  .in('company.contacts.status', ['confirmed', 'suggested'])
  .eq('company.excluded.kind', 'company');
const settingRows = () => supabase.from('settings').select('key, value').in('key', FOLLOWUP_SETTING_KEYS);

/** Reads the board: at most 500 leads, newest first. */
export async function fetchLeadFlowBoard({ owner, userId }: LeadFlowBoardArgs, now: Date = new Date()): Promise<LeadFlowBoardCard[]> {
  let cards = flowRows().not('status', 'in', '(rejected,deferred)');
  if (owner === 'me') cards = cards.eq('owner_id', userId);
  const [rows, settings] = await Promise.all([
    cards.order('id', { ascending: false }).limit(FLOW_BOARD_LIMIT),
    settingRows(),
  ]);
  const boardRows: FlowBoardRow[] = unwrap(rows);
  return assembleBoard(boardRows, followupSettings(unwrap(settings)), now);
}

/** The lead-flow board of one person (`owner: 'me'`) or of everyone (`owner: 'all'`). */
export function leadFlowBoardQuery({ owner, userId }: LeadFlowBoardArgs) {
  return queryOptions({
    queryKey: ['leads', 'flow', { owner, userId: owner === 'me' ? userId : null }],
    queryFn: () => fetchLeadFlowBoard({ owner, userId }),
  });
}

/**
 * Where one lead stands and its next step, by the same rules as the board, so that a lead's page and the board never
 * say different things. Null when the lead is out of the flow or does not exist. A lead of an excluded company, which
 * the board hides, still has its next step here.
 */
export function leadFlowCardQuery(leadId: number) {
  return queryOptions({
    queryKey: ['leads', 'flow', 'card', leadId],
    queryFn: async (): Promise<LeadFlowBoardCard | null> => {
      const [row, settings] = await Promise.all([flowRows().eq('id', leadId).maybeSingle(), settingRows()]);
      const found: FlowBoardRow | null = unwrap(row);
      return found === null ? null : flowCardFor(found, followupSettings(unwrap(settings)));
    },
  });
}

// ---------------------------------------------------------------- writing

/**
 * Sets the date of a lead's next step (YYYY-MM-DD). The date is the due date of the company's earliest open task
 * (rule R-FLOW-16): that task is moved, or, when the company has none, a task of the lead is made from `newTask`.
 * With null the task's date is cleared; without a task there is nothing to clear.
 */
export async function setNextStepDate(
  card: Pick<LeadFlowBoardCard, 'id' | 'company_id' | 'next_task'>,
  date: string | null,
  newTask: { description: string; assigneeId: string },
): Promise<void> {
  if (card.next_task !== null) await setTaskDueDate(card.next_task.id, date);
  else if (date !== null) {
    await createTask({ company_id: card.company_id, lead_id: card.id, description: newTask.description, assignee_id: newTask.assigneeId, due_date: date });
  }
}
