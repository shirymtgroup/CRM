// Reads every row of a query: the database answers with at most 1,000 rows at a time.

import { unwrap, type DataResult } from './result.ts';

export const PAGE_ROWS = 1000;

/** `page` builds the query for the rows from `from` to `to` (both included); it must have a fixed order. */
export async function readAll<Row>(page: (from: number, to: number) => PromiseLike<DataResult<Row[]>>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE_ROWS) {
    const part = unwrap(await page(from, from + PAGE_ROWS - 1));
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
}
