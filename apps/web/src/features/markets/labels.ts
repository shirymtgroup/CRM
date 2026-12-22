// The words and colours for what is known in a market. Values come from the database as text; an unknown one is shown
// as it is.

import { MARKETS, MARKET_FITS, MARKET_STATUSES } from '@ymt/domain';
import type { StringKey, Translate } from '@/shared/i18n/index.ts';
import type { Tone } from '@/shared/ui/index.ts';
import type { MarketFit } from './types.ts';

function oneOf<Value extends string>(list: readonly Value[], value: string): value is Value {
  return list.some((item) => item === value);
}

export const marketLabel = (t: Translate, market: string) => (oneOf(MARKETS, market) ? t(`companies.market.${market}` satisfies StringKey) : market);
export const marketStatusLabel = (t: Translate, status: string) => (oneOf(MARKET_STATUSES, status) ? t(`companies.marketStatus.${status}` satisfies StringKey) : status);
export const marketFitLabel = (t: Translate, fit: string) => (oneOf(MARKET_FITS, fit) ? t(`companies.marketFit.${fit}` satisfies StringKey) : fit);

export const MARKET_FIT_TONES: Record<MarketFit, Tone> = { fit: 'success', possible: 'info', no_fit: 'neutral', unknown: 'neutral' };
export function marketFitTone(fit: string): Tone {
  return oneOf(MARKET_FITS, fit) ? MARKET_FIT_TONES[fit] : 'neutral';
}
