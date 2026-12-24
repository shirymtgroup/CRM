import type { BoardStatus, CompanyKind, LeadFlow, LeadStage, LeadStatus } from '@ymt/domain';
import type { Tables } from '@/shared/supabase/index.ts';

export interface LeadFlowBoardArgs {
  /** `me`: the leads this person owns. `all`: everyone's, unassigned leads included. */
  owner: 'me' | 'all';
  /** The signed-in person's profile id. */
  userId: string;
}

export interface FollowupSettings {
  max_followups: number;
  followup_after_days: number;
}

type FlowContactRow = Pick<Tables<'contacts'>, 'id' | 'full_name' | 'job_title' | 'email' | 'phone' | 'linkedin_url' | 'verified' | 'opted_out_at'
  | 'status'>;

/** One lead as the board query reads it: the lead with everything its flow is derived from. */
export type FlowBoardRow = Pick<Tables<'leads'>, 'id' | 'company_id' | 'status' | 'stage' | 'owner_id' | 'created_at' | 'decided_at' | 'replied_at'
  | 'stage_changed_at' | 'closed_at' | 'close_reason' | 'close_note' | 'target_country' | 'need_type' | 'business_need' | 'deal_model'
  | 'expected_value_usd' | 'approach_step'> & {
  owner: Pick<Tables<'profiles'>, 'display_name'> | null;
  company: Pick<Tables<'companies'>, 'id' | 'name' | 'kind' | 'general_email' | 'general_phone'> & {
    /** The confirmed and the suggested people of the company (not the dismissed ones). */
    contacts: FlowContactRow[];
    /** Every meeting of the company, whatever the lead. */
    meetings: Pick<Tables<'meetings'>, 'id' | 'status' | 'scheduled_at' | 'created_at' | 'lead_id' | 'kind'>[];
    tasks: Pick<Tables<'tasks'>, 'id' | 'description' | 'due_date' | 'done'>[];
    /** Every message out to the company, in the CRM or outside it. */
    outbound: Pick<Tables<'activities'>, 'occurred_at' | 'channel'>[];
    /** Exclusions of kind "company" linked to this company. */
    excluded: Pick<Tables<'exclusions'>, 'id'>[];
  };
  /** Drafts written for this lead. */
  drafts: Pick<Tables<'drafts'>, 'id' | 'kind' | 'status' | 'channel' | 'contact_id' | 'created_at' | 'sent_at'>[];
};

export type FlowContact = Pick<Tables<'contacts'>, 'id' | 'full_name' | 'job_title' | 'email' | 'phone' | 'linkedin_url'>;

export interface FlowLastAction {
  type: 'sent' | 'invite' | 'reply' | 'meeting';
  /** The channel of a sent message or a connection request; null for a reply and a meeting. */
  channel: string | null;
  at: string;
}

export type FlowNextTask = Pick<Tables<'tasks'>, 'id' | 'description' | 'due_date'>;

/** One lead on the lead-flow board. */
export interface LeadFlowBoardCard {
  id: number;
  company_id: number;
  company_name: string;
  company_kind: CompanyKind;
  status: LeadStatus;
  /** Set once the lead is accepted. */
  stage: LeadStage | null;
  /** What the company needs; also the lead's title. */
  business_need: string;
  deal_model: string | null;
  expected_value_usd: number;
  owner_id: string | null;
  owner_name: string | null;
  target_country: string;
  need_type: string;
  created_at: string;
  /** When the company replied, if it did. */
  replied_at: string | null;
  /** The status the companies board shows for this lead (rule R-BOARD-02), in the same words. */
  board_status: BoardStatus;
  /** Where the lead stands and the one next action that moves it on. */
  flow: LeadFlow;
  /** How the meeting of the next step is held; null when there is none or it does not say. */
  meeting_kind: string | null;
  /** The person to talk to: not opted out, role-checked first, then the oldest (rule R-FLOW-15). */
  contact: FlowContact | null;
  /** The latest of: last message out (in the CRM or outside it), the reply, the last meeting that took place (rule R-FLOW-17). */
  last_action: FlowLastAction | null;
  /** The company's earliest open task. */
  next_task: FlowNextTask | null;
  /** The task's due date; else the follow-up due date or the meeting time (rule R-FLOW-16). */
  next_date: string | null;
}
