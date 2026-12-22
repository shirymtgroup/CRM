import type { BoardStatus, MARKETS, MARKET_FITS, MARKET_STATUSES, Reapproach } from '@ymt/domain';
import type { CompanyLead } from '@/features/leads/index.ts';
import type { Tables, TablesInsert, TablesUpdate } from '@/shared/supabase/index.ts';

export type Company = Tables<'companies'>;

export type Market = (typeof MARKETS)[number];
export type MarketStatus = (typeof MARKET_STATUSES)[number];
export type MarketFit = (typeof MARKET_FITS)[number];

/** What is known about the company in one market (one entry of `companies.markets`). */
export type MarketEntry = {
  status: MarketStatus;
  fit: MarketFit;
  note: string | null;
  source_url: string | null;
  /** UTC, "YYYY-MM-DDTHH:MM:SS.sssZ". */
  checked_at: string | null;
};
/** `companies.markets` as read: the known markets only. */
export type CompanyMarkets = Partial<Record<Market, MarketEntry>>;

export interface CompanyFilters {
  /** Free text, looked for in the name and the notes. */
  search?: string;
  industry?: string;
  /** Only companies marked as clients. */
  clientsOnly?: boolean;
}

/** A lead as the board reads it: what `boardStatus` needs, its owner and its close note. */
export type BoardLead = Pick<Tables<'leads'>, 'id' | 'status' | 'stage' | 'close_reason' | 'approach_step' | 'owner_id' | 'close_note' | 'created_at'>;
/** An open task of the company that is not a client commitment: a candidate for the board's "next step". */
export type BoardTask = Pick<Tables<'tasks'>, 'id' | 'description' | 'due_date' | 'assignee_id'>;
/** A confirmed contact as the board and its side panel show it. */
export type BoardContact = Pick<Tables<'contacts'>, 'id' | 'full_name' | 'job_title' | 'email' | 'phone' | 'linkedin_url'>;

/** One row of the companies list (the companies board). */
export type CompanyListRow = Pick<Company, 'id' | 'name' | 'industry' | 'country' | 'website' | 'employees_min' | 'employees_max'
  | 'revenue_usd_min' | 'revenue_usd_max' | 'is_client' | 'origin' | 'updated_at' | 'description' | 'notes' | 'original_disqualification'
  | 'search_template_codes' | 'outreach_owner_id'> & {
  /** `companies.reapproach`, the known values only. */
  reapproach: Reapproach | null;
  /** Confirmed contacts whose role was checked. */
  verified_contacts: number;
  /** One of its leads was accepted. */
  in_flow: boolean;
  /** The first confirmed contact: role-checked ones first, then by name. */
  main_contact: BoardContact | null;
  /** Every confirmed contact, in the same order. */
  contacts: BoardContact[];
  open_leads: number;
  /** The expected value of its open leads together (USD). */
  open_lead_value: number;
  /** The latest activity on an open lead, or the last change of the company. */
  last_activity_at: string;
  markets: CompanyMarkets;
  /** The lead the board reads (`currentLead`): the newest open lead, else the newest lead. */
  current_lead: BoardLead | null;
  /** Computed from the current lead, never stored. */
  board_status: BoardStatus;
  /** Who is shown as responsible: the current lead's owner, else `outreach_owner_id`. A profile id. */
  owner_id: string | null;
  /** The open task with the earliest due date (undated ones last). */
  next_step: BoardTask | null;
  /** Outbound activities ("touches") and the date-time of the latest one. */
  touches: number;
  last_touch_at: string | null;
};

/** The company columns the board and its side panel change directly. */
export type CompanyBoardChanges = Pick<TablesUpdate<'companies'>, 'industry' | 'description' | 'notes' | 'original_disqualification'
  | 'search_template_codes' | 'outreach_owner_id'> & { reapproach?: Reapproach | null };

/** A search template as the mandate picker lists it. */
export type MandateOption = Pick<Tables<'search_templates'>, 'code' | 'name'>;

export type CompanyDuplicate = Pick<Company, 'id' | 'name' | 'website'>;

export interface CompanyMarketInput {
  market: Market;
  status: MarketStatus;
  fit: MarketFit;
  note?: string | null;
}

/** Everything the company page shows about the company itself. Its timeline and tasks are read by their own features. */
export type CompanyDetail = Omit<Company, 'markets'> & {
  markets: CompanyMarkets;
  /** Every person of the company, suggested ones included: role-checked first, then by name. */
  contacts: Tables<'contacts'>[];
  /** Newest first. */
  leads: CompanyLead[];
  /** Exclusions of kind "company" linked to the company. */
  excluded: Pick<Tables<'exclusions'>, 'id' | 'reason'>[];
};

/** What a person may fill in. The database sets `origin = manual`, the dates and the id. */
export type CompanyInput = Pick<TablesInsert<'companies'>, 'name' | 'industry' | 'country' | 'website' | 'employees_min' | 'employees_max'
  | 'revenue_usd_min' | 'revenue_usd_max' | 'other_names' | 'export_proof' | 'is_client' | 'notes' | 'description' | 'general_email'
  | 'general_phone' | 'linkedin_page_url' | 'contact_page_url' | 'registry_number'>;

/** The longest text each field takes. */
export const COMPANY_LIMITS = { name: 200, industry: 120, country: 80, notes: 5000 } as const;
