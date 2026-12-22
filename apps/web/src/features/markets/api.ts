// What is known about a company in each Asian market (`companies.markets`). Shown on the company and on its leads.

import { MARKETS, MARKET_FITS, MARKET_STATUSES } from '@ymt/domain';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap, type Json, type Tables } from '@/shared/supabase/index.ts';
import type { CompanyMarketInput, CompanyMarkets, MarketEntry } from './types.ts';

const isObject = (value: Json | undefined): value is { [key: string]: Json | undefined } => (
  typeof value === 'object' && value !== null && !Array.isArray(value));
const textOrNull = (value: Json | undefined): string | null => (typeof value === 'string' ? value : null);

/** The markets stored on a company (jsonb keyed by market), the known ones only; an entry with an unknown value is left out. */
export function readMarkets(value: Json): CompanyMarkets {
  const markets: CompanyMarkets = {};
  if (!isObject(value)) return markets;
  for (const market of MARKETS) {
    const entry = value[market];
    if (!isObject(entry)) continue;
    const status = MARKET_STATUSES.find((item) => item === entry.status);
    const fit = MARKET_FITS.find((item) => item === entry.fit);
    if (status === undefined || fit === undefined) continue;
    markets[market] = { status, fit, note: textOrNull(entry.note), source_url: textOrNull(entry.source_url), checked_at: textOrNull(entry.checked_at) };
  }
  return markets;
}

/**
 * Sets what is known about the company in one Asian market. The markets are one jsonb value on the company: the entry
 * of this market is replaced (its source is kept). The others are read again first, so that a screen that was opened
 * before someone else's change does not write the old values back.
 */
export async function saveCompanyMarket(companyId: number, input: CompanyMarketInput): Promise<Tables<'companies'>> {
  const answer = await supabase.from('companies').select('markets').eq('id', companyId).single();
  throwIfError(answer.error);
  const stored = answer.data?.markets;
  const note = input.note?.trim() ?? '';
  const entry: MarketEntry = {
    status: input.status, fit: input.fit, note: note === '' ? null : note, source_url: readMarkets(stored ?? null)[input.market]?.source_url ?? null,
    checked_at: new Date().toISOString(),
  };
  const markets = { ...(isObject(stored) ? stored : {}), [input.market]: { ...entry } };
  const saved = await supabase.from('companies').update({ markets }).eq('id', companyId).select().single();
  return unwrap(saved);
}
