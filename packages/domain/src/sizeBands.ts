// Size bands by headcount and by annual revenue in USD (YMT's internal bands).
import type { SizeBand } from './enums.ts';

interface Band { band: SizeBand; min: number; max: number }

/** `max` is inclusive for employees and exclusive for revenue, exactly as the dictionary defines them. */
export const EMPLOYEE_BANDS: readonly Band[] = [
  { band: 'micro', min: 1, max: 9 },
  { band: 'small', min: 10, max: 49 },
  { band: 'medium', min: 50, max: 249 },
  { band: 'large', min: 250, max: 999 },
  { band: 'enterprise', min: 1000, max: Infinity },
];
export const REVENUE_BANDS: readonly Band[] = [
  { band: 'micro', min: 0, max: 1_000_000 },
  { band: 'small', min: 1_000_000, max: 10_000_000 },
  { band: 'medium', min: 10_000_000, max: 100_000_000 },
  { band: 'large', min: 100_000_000, max: 500_000_000 },
  { band: 'enterprise', min: 500_000_000, max: Infinity },
];

function bandOf(bands: readonly Band[], value: number, maxInclusive: boolean): SizeBand {
  const match = bands.find((b) => value >= b.min && (maxInclusive ? value <= b.max : value < b.max));
  if (!match) throw new Error(`No size band for value ${value}`);
  return match.band;
}

/** A single number is a range with min = max. A range that crosses a boundary is "spans_multiple". Missing numbers are "unknown". */
function bandForRange(bands: readonly Band[], min: number | null, max: number | null, maxInclusive: boolean): SizeBand {
  const low = min ?? max;
  const high = max ?? min;
  if (low === null || high === null) return 'unknown';
  if (low > high) throw new Error(`Invalid range ${low}–${high}`);
  const first = bandOf(bands, low, maxInclusive);
  return first === bandOf(bands, high, maxInclusive) ? first : 'spans_multiple';
}

export function employeeBand(min: number | null, max: number | null): SizeBand {
  return bandForRange(EMPLOYEE_BANDS, min, max, true);
}

export function revenueBand(minUsd: number | null, maxUsd: number | null): SizeBand {
  return bandForRange(REVENUE_BANDS, minUsd, maxUsd, false);
}
