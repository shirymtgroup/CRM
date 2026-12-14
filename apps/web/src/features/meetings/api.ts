// Every read and write of meetings. Scheduling, changing and cancelling go through the database functions of migration
// 12 (schedule_meeting, change_meeting, cancel_meeting); the summary, decisions and follow-up tasks are saved in one go
// by complete_meeting (migration 9). The database checks every rule; the checks here only give a quicker answer.

import { queryOptions } from '@tanstack/react-query';
import type { LeadStage } from '@ymt/domain';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap, unwrapCount, type SupabaseFailure } from '@/shared/supabase/index.ts';
import type { Tables } from '@/shared/supabase/index.ts';

export const MEETING_LIST_LIMIT = 300;
export const TITLE_MAX = 200;
export const LOCATION_MAX = 200;
export const SUMMARY_MAX = 10_000;
export const DECISIONS_MAX = 5_000;
export const TASK_DESCRIPTION_MAX = 500;
export const CANCEL_REASON_MAX = 1_000;
export const DURATION_MIN = 5;
export const DURATION_MAX = 720;
export const DEFAULT_DURATION = 60;

/** The columns migration 12 adds to `meetings`, until types are regenerated. */
interface MeetingGateColumns {
  /** The company's people invited, in the order they were chosen; the first is `contact_id`. */
  attendee_contact_ids: number[];
  /** YMT people (profile ids) taking part. */
  attendee_person_ids: string[];
  cancel_reason: string | null;
}

export type Meeting = Tables<'meetings'> & MeetingGateColumns;
type PersonName = Pick<Tables<'profiles'>, 'id' | 'display_name'>;

/** A meeting with the names a list and the panel show. */
export type MeetingItem = Meeting & {
  company: Pick<Tables<'companies'>, 'id' | 'name'> | null;
  lead: Pick<Tables<'leads'>, 'id' | 'business_need' | 'status' | 'stage' | 'owner_id'> | null;
  contact: Pick<Tables<'contacts'>, 'id' | 'full_name' | 'job_title'> | null;
  organizer: PersonName | null;
};

export type MeetingTask = Pick<Tables<'tasks'>, 'id' | 'description' | 'due_date' | 'done' | 'is_client_commitment'> & { assignee: PersonName | null };
/** One meeting with the tasks its summary made. */
export type MeetingDetail = MeetingItem & { tasks: MeetingTask[] };

const ITEM_COLUMNS = `*, company:companies(id, name), lead:leads(id, business_need, status, stage, owner_id),
  contact:contacts(id, full_name, job_title), organizer:profiles(id, display_name)`;
const DETAIL_COLUMNS = `${ITEM_COLUMNS}, tasks(id, description, due_date, done, is_client_commitment, assignee:profiles(id, display_name))`;

// The generated types know neither the new columns nor the new functions yet: the answers are read as these types.
const asItems = (rows: unknown): MeetingItem[] => rows as MeetingItem[];
type GateFunction = 'schedule_meeting' | 'change_meeting' | 'cancel_meeting';
type GateAnswer = { data: unknown; error: null } | { data: null; error: SupabaseFailure };
/** Calls a function of migration 12, until types are regenerated. */
async function callGate(name: GateFunction, args: Record<string, unknown>): Promise<Meeting> {
  const client = supabase as unknown as { rpc: (fn: GateFunction, params: Record<string, unknown>) => PromiseLike<GateAnswer> };
  return unwrap(await client.rpc(name, args)) as Meeting;
}

// ---------------------------------------------------------------- pure: states and days

export type MeetingState = 'scheduled' | 'toSummarize' | 'done' | 'cancelled';

/** A meeting to summarise is one still scheduled whose time has passed (rule R-MEET-10). */
export function needsSummary(meeting: Pick<Meeting, 'status' | 'scheduled_at'>, now: Date = new Date()): boolean {
  return meeting.status === 'scheduled' && Date.parse(meeting.scheduled_at) < now.getTime();
}

export function meetingState(meeting: Pick<Meeting, 'status' | 'scheduled_at'>, now: Date = new Date()): MeetingState {
  if (meeting.status === 'done') return 'done';
  if (meeting.status === 'cancelled') return 'cancelled';
  return needsSummary(meeting, now) ? 'toSummarize' : 'scheduled';
}

/** The local calendar day (YYYY-MM-DD) of a date-time: meetings are grouped by the day the person sees. */
export function localDay(value: string | Date): string {
  const date = new Date(value);
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** When the meeting ends. */
export function endOf(meeting: Pick<Meeting, 'scheduled_at' | 'duration_minutes'>): Date {
  return new Date(Date.parse(meeting.scheduled_at) + meeting.duration_minutes * 60_000);
}

/**
 * The next meeting of a list that is still to come, and the oldest one waiting for its summary (the lead page's next
 * step and Today read these).
 */
export function meetingsAhead<Item extends Pick<Meeting, 'status' | 'scheduled_at'>>(meetings: readonly Item[], now: Date = new Date()) {
  const scheduled = meetings.filter((meeting) => meeting.status === 'scheduled')
    .sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
  return {
    next: scheduled.find((meeting) => !needsSummary(meeting, now)) ?? null,
    toSummarize: scheduled.find((meeting) => needsSummary(meeting, now)) ?? null,
  };
}

// ---------------------------------------------------------------- reading

export const MEETING_VIEWS = ['upcoming', 'summarize', 'past'] as const;
export type MeetingView = (typeof MEETING_VIEWS)[number];

export function isMeetingView(value: string | null): value is MeetingView {
  return MEETING_VIEWS.some((view) => view === value);
}

export interface MeetingListArgs {
  view: MeetingView;
  /** Only meetings the person organises or takes part in. */
  mine: boolean;
  /** The signed-in person's profile id. */
  userId: string;
}

/** "Mine": the person organises the meeting or is one of its YMT attendees. */
const mineFilter = (userId: string) => `organizer_id.eq.${userId},attendee_person_ids.cs.{${userId}}`;

/**
 * One view of the Meetings screen, at most 300: upcoming (scheduled, still ahead, soonest first), to summarise
 * (scheduled, time passed, oldest first; rule R-MEET-10) and past (done or cancelled, latest first).
 */
export async function fetchMeetings({ view, mine, userId }: MeetingListArgs, now: Date = new Date()): Promise<MeetingItem[]> {
  let query = supabase.from('meetings').select(ITEM_COLUMNS);
  if (view === 'past') query = query.in('status', ['done', 'cancelled']);
  else if (view === 'upcoming') query = query.eq('status', 'scheduled').gte('scheduled_at', now.toISOString());
  else query = query.eq('status', 'scheduled').lt('scheduled_at', now.toISOString());
  if (mine) query = query.or(mineFilter(userId));
  const answer = await query.order('scheduled_at', { ascending: view !== 'past' }).order('id').limit(MEETING_LIST_LIMIT);
  return asItems(unwrap(answer));
}

export function meetingsQuery(args: MeetingListArgs) {
  return queryOptions({
    queryKey: ['meetings', 'list', { view: args.view, mine: args.mine, userId: args.mine ? args.userId : null }],
    queryFn: () => fetchMeetings(args),
  });
}

/** How many of the person's meetings wait for a summary (the amber count of the sidebar and the filter). */
export function toSummarizeCountQuery(userId: string) {
  return queryOptions({
    queryKey: ['meetings', 'toSummarize', userId],
    queryFn: async (): Promise<number> => unwrapCount(await supabase.from('meetings').select('id', { count: 'exact', head: true })
      .eq('status', 'scheduled').lt('scheduled_at', new Date().toISOString()).or(mineFilter(userId))),
  });
}

/** The person's scheduled meetings up to `until` (ISO date-time), those waiting for a summary included: Today's rows. */
export function myMeetingsUntilQuery({ userId, until }: { userId: string; until: string }) {
  return queryOptions({
    queryKey: ['meetings', 'mine', userId, until],
    queryFn: async (): Promise<MeetingItem[]> => asItems(unwrap(await supabase.from('meetings').select(ITEM_COLUMNS)
      .eq('status', 'scheduled').lt('scheduled_at', until).or(mineFilter(userId))
      .order('scheduled_at').order('id').limit(MEETING_LIST_LIMIT))),
  });
}

/** One meeting with its tasks; null when there is no such meeting. */
export function meetingDetailQuery(id: number) {
  return queryOptions({
    queryKey: ['meetings', 'detail', id],
    queryFn: async (): Promise<MeetingDetail | null> => {
      const row: unknown = unwrap(await supabase.from('meetings').select(DETAIL_COLUMNS).eq('id', id).maybeSingle());
      return row as MeetingDetail | null;
    },
  });
}

/** The meetings of a lead, latest first. */
export function leadMeetingsQuery(leadId: number) {
  return queryOptions({
    queryKey: ['meetings', 'lead', leadId],
    queryFn: async (): Promise<MeetingItem[]> => asItems(unwrap(await supabase.from('meetings').select(ITEM_COLUMNS).eq('lead_id', leadId)
      .order('scheduled_at', { ascending: false }).order('id', { ascending: false }))),
  });
}

/** The meetings of a company, latest first. */
export function companyMeetingsQuery(companyId: number) {
  return queryOptions({
    queryKey: ['meetings', 'company', companyId],
    queryFn: async (): Promise<MeetingItem[]> => asItems(unwrap(await supabase.from('meetings').select(ITEM_COLUMNS).eq('company_id', companyId)
      .order('scheduled_at', { ascending: false }).order('id', { ascending: false }).limit(MEETING_LIST_LIMIT))),
  });
}

/** A company a meeting can be scheduled with, for the schedule dialog opened from the Meetings screen. */
export type CompanyChoice = Pick<Tables<'companies'>, 'id' | 'name'>;

/** Companies whose name contains the text, at most 20, by name. */
export async function searchCompanies(text: string): Promise<CompanyChoice[]> {
  const term = text.trim().replace(/[%_,()]/g, ' ');
  if (term === '') return [];
  return unwrap(await supabase.from('companies').select('id, name').ilike('name', `%${term}%`).order('name').limit(20));
}

/** The open leads of a company, to link a new meeting to one. */
export function openLeadsQuery(companyId: number) {
  return queryOptions({
    queryKey: ['leads', 'open', companyId],
    queryFn: async (): Promise<Pick<Tables<'leads'>, 'id' | 'business_need' | 'stage'>[]> => unwrap(await supabase.from('leads')
      .select('id, business_need, stage').eq('company_id', companyId).eq('status', 'open').order('id', { ascending: false })),
  });
}

// ---------------------------------------------------------------- writing

export interface MeetingInput {
  /** What the meeting is for; its title. */
  title: string;
  /** ISO date-time. */
  scheduled_at: string;
  duration_minutes: number;
  /** A place or a link; empty for none. */
  location: string;
  /** The company's confirmed people, the main one first. */
  contact_ids: readonly number[];
  /** YMT people (profile ids). */
  person_ids: readonly string[];
}

export type ScheduleInput = MeetingInput & {
  /** The open lead the meeting is about; the company is then the lead's. */
  lead_id: number | null;
  company_id: number | null;
};

export type MeetingProblem = 'title' | 'titleLong' | 'time' | 'duration' | 'locationLong';

/** What is wrong with the fields before they are sent; empty when they look right (the database checks again). */
export function meetingProblems(input: Pick<MeetingInput, 'title' | 'scheduled_at' | 'duration_minutes' | 'location'>): MeetingProblem[] {
  const problems: MeetingProblem[] = [];
  const title = input.title.trim();
  if (title === '') problems.push('title');
  else if (title.length > TITLE_MAX) problems.push('titleLong');
  if (input.scheduled_at === '' || Number.isNaN(Date.parse(input.scheduled_at))) problems.push('time');
  if (!Number.isInteger(input.duration_minutes) || input.duration_minutes < DURATION_MIN || input.duration_minutes > DURATION_MAX) problems.push('duration');
  if (input.location.trim().length > LOCATION_MAX) problems.push('locationLong');
  return problems;
}

/** Schedules a meeting (rules R-MEET-01, R-MEET-02, R-MEET-04); from a lead at stage approach the lead moves to stage meeting. */
export async function scheduleMeeting(input: ScheduleInput): Promise<Meeting> {
  return callGate('schedule_meeting', {
    p_title: input.title.trim(),
    p_scheduled_at: input.scheduled_at,
    p_lead_id: input.lead_id,
    p_company_id: input.lead_id === null ? input.company_id : null,
    p_duration_minutes: input.duration_minutes,
    p_location: input.location.trim(),
    p_contact_ids: [...input.contact_ids],
    p_person_ids: [...input.person_ids],
  });
}

/** Changes (reschedules) a scheduled meeting: every field is sent, the attendees replace the old ones (rule R-MEET-07). */
export async function changeMeeting(id: number, input: MeetingInput): Promise<Meeting> {
  return callGate('change_meeting', {
    p_meeting_id: id,
    p_title: input.title.trim(),
    p_scheduled_at: input.scheduled_at,
    p_duration_minutes: input.duration_minutes,
    p_location: input.location.trim(),
    p_contact_ids: [...input.contact_ids],
    p_person_ids: [...input.person_ids],
  });
}

/** Cancels a scheduled meeting, with an optional reason (rule R-MEET-07). */
export async function cancelMeeting(id: number, reason: string): Promise<Meeting> {
  const text = reason.trim();
  if (text.length > CANCEL_REASON_MAX) throw new Error(`The reason is longer than ${CANCEL_REASON_MAX} characters.`);
  return callGate('cancel_meeting', { p_meeting_id: id, ...(text === '' ? {} : { p_reason: text }) });
}

export interface SummaryTask {
  description: string;
  /** A listed person (profile id). */
  assignee_id: string;
  /** YYYY-MM-DD, or empty for none. */
  due_date: string;
  is_client_commitment: boolean;
}

export interface MeetingSummary {
  summary: string;
  decisions: string;
  tasks: readonly SummaryTask[];
  /** Where the linked open lead goes next; null leaves its stage as it is. */
  stage: LeadStage | null;
}

export type SummaryProblem = 'summary' | 'summaryLong' | 'decisionsLong' | 'taskDescription' | 'taskLong' | 'taskAssignee';

export function summaryProblems(input: MeetingSummary): SummaryProblem[] {
  const problems = new Set<SummaryProblem>();
  const summary = input.summary.trim();
  if (summary === '') problems.add('summary');
  else if (summary.length > SUMMARY_MAX) problems.add('summaryLong');
  if (input.decisions.trim().length > DECISIONS_MAX) problems.add('decisionsLong');
  for (const task of input.tasks) {
    const description = task.description.trim();
    if (description === '') problems.add('taskDescription');
    else if (description.length > TASK_DESCRIPTION_MAX) problems.add('taskLong');
    if (task.assignee_id === '') problems.add('taskAssignee');
  }
  return [...problems];
}

/**
 * Saves the summary of a meeting in one go (rules R-MEET-08, R-MEET-09): it becomes done, its tasks are created for
 * the meeting, its company and its lead, the company's timeline gets "title: summary", and the lead may move stage.
 */
export async function completeMeeting(id: number, input: MeetingSummary): Promise<Meeting> {
  const decisions = input.decisions.trim();
  const answer = await supabase.rpc('complete_meeting', {
    p_meeting_id: id,
    p_summary: input.summary.trim(),
    ...(decisions === '' ? {} : { p_decisions: decisions }),
    p_tasks: input.tasks.map((task) => ({
      description: task.description.trim(),
      assignee_id: task.assignee_id,
      due_date: task.due_date === '' ? null : task.due_date,
      is_client_commitment: task.is_client_commitment,
    })),
    ...(input.stage === null ? {} : { p_stage: input.stage }),
  });
  return unwrap(answer) as Meeting;
}
