import type { MARKETS, MARKET_FITS, MARKET_STATUSES } from '@ymt/domain';
import type { CompanyLead } from '@/features/leads/index.ts';
import type { Tables, TablesInsert } from '@/shared/supabase/index.ts';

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

/** One row of the companies list. */
export type CompanyListRow = Pick<Company, 'id' | 'name' | 'industry' | 'country' | 'website' | 'employees_min' | 'employees_max'
  | 'revenue_usd_min' | 'revenue_usd_max' | 'is_client' | 'origin' | 'updated_at'> & {
  /** Confirmed contacts whose role was checked. */
  verified_contacts: number;
  /** One of its leads was accepted. */
  in_flow: boolean;
  /** The first confirmed contact: role-checked ones first, then by name. */
  main_contact: Pick<Tables<'contacts'>, 'id' | 'full_name'> | null;
  open_leads: number;
  /** The expected value of its open leads together (USD). */
  open_lead_value: number;
  /** The latest activity on an open lead, or the last change of the company. */
  last_activity_at: string;
  markets: CompanyMarkets;
};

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
