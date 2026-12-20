// SQL literals. Postgres runs with standard_conforming_strings on (the default since 9.1): inside '…' only the quote
// is special, so it is doubled; backslashes, Hebrew and newlines are written as they are.

export type SqlValue = string | number | boolean | null | undefined | readonly string[];

/** The dollar-quote tag of the import's DO blocks; no value may contain it. */
export const BLOCK_TAG = '$tracker$';

export function literal(value: SqlValue): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Not a finite number: ${value}`);
    return String(value);
  }
  if (Array.isArray(value)) return `array[${value.map((item) => literal(item)).join(', ')}]::text[]`;
  const text = String(value).replace(/\u0000/g, '');
  if (text.includes(BLOCK_TAG)) throw new Error(`A value contains ${BLOCK_TAG}, which ends the import's SQL blocks.`);
  return `'${text.replaceAll("'", "''")}'`;
}

/** A calendar date as a date literal. */
export const dateLiteral = (day: string | null): string => (day === null ? 'null' : `${literal(day)}::date`);

/** A moment as a timestamptz literal. */
export const timeLiteral = (moment: string | null): string => (moment === null ? 'null' : `${literal(moment)}::timestamptz`);
