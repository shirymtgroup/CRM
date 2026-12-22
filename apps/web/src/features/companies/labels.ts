// The words for a company's classification values. Values come from the database as text, so each lookup checks the
// value against the domain list first; an unknown one is shown as it is.

import { COMPANY_ORIGINS, EXPORT_PROOFS, employeeBand, type SizeBand } from '@ymt/domain';
import type { StringKey, Translate } from '@/shared/i18n/index.ts';

function oneOf<Value extends string>(list: readonly Value[], value: string): value is Value {
  return list.some((item) => item === value);
}

export const exportProofLabel = (t: Translate, proof: string) => (oneOf(EXPORT_PROOFS, proof) ? t(`companies.exportProof.${proof}` satisfies StringKey) : proof);
export const originLabel = (t: Translate, origin: string) => (oneOf(COMPANY_ORIGINS, origin) ? t(`companies.origin.${origin}` satisfies StringKey) : origin);
export const sizeBandLabel = (t: Translate, band: SizeBand) => t(`companies.sizeBand.${band}` satisfies StringKey);

/**
 * The size band of a head count range (a single known number is min = max); null when nothing is known or the numbers
 * fit no band (zero, or a minimum above the maximum).
 */
export function sizeBandOf(min: number | null, max: number | null): SizeBand | null {
  if (min === null && max === null) return null;
  try {
    return employeeBand(min, max);
  } catch {
    return null;
  }
}

/** A range as text: "50" when min = max (or only one is known), else "50–200". */
export function rangeText(min: number | null, max: number | null, format: (value: number) => string): string | null {
  if (min === null && max === null) return null;
  if (min === null || max === null || min === max) return format(min ?? max ?? 0);
  return `${format(min)}–${format(max)}`;
}

/**
 * A range typed by a person: "50", "50-200" or "50–200" (commas allowed). Empty text is "unknown" (both null);
 * undefined when it is not a range of whole numbers zero or more with the smaller one first.
 */
export function parseRange(text: string | null): { min: number | null; max: number | null } | undefined {
  const trimmed = (text ?? '').replace(/,/g, '').trim();
  if (trimmed === '') return { min: null, max: null };
  const match = /^(\d+)\s*(?:[-–]\s*(\d+))?$/.exec(trimmed);
  if (!match?.[1]) return undefined;
  const min = Number(match[1]);
  const max = match[2] === undefined ? min : Number(match[2]);
  return min <= max ? { min, max } : undefined;
}
