import type { MARKETS, MARKET_FITS, MARKET_STATUSES } from '@ymt/domain';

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

export interface CompanyMarketInput {
  market: Market;
  status: MarketStatus;
  fit: MarketFit;
  note?: string | null;
}
