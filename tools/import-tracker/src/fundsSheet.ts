// Reads the funds tab of the tracker sheet ("קרנות PE-VC") into plain rows: one row per person at a fund. Columns are
// found by their header text, never by position, as sheet.ts does for the companies tab.
import { calendarDate, cellText, readSheetTable } from './sheet.ts';

/** One person row of the funds tab, trimmed; empty cells are null. */
export interface FundRow {
  /** The row number in the sheet (the header is row 1). */
  row: number;
  tier: string | null;
  name: string;
  firm: string;
  type: string | null;
  role: string | null;
  angle: string | null;
  beforeContacting: string | null;
  /** As written in the sheet; a date cell becomes its calendar day "YYYY-MM-DD". */
  tomerSince: string | null;
  linkedin: string | null;
  email: string | null;
  owner: string | null;
  status: string;
  notes: string | null;
}

export const FUNDS_SHEET_NAME = 'קרנות PE-VC';

/** Header text of each field. */
export const FUNDS_HEADERS = {
  tier: 'Tier', name: 'Name', firm: 'Firm', type: 'Type', role: 'Role / note', angle: 'YMT angle',
  beforeContacting: 'Before contacting', tomerSince: 'Tomer connected since', linkedin: 'LinkedIn',
  email: 'Email (LinkedIn export)', owner: 'אחראי', status: 'סטטוס', notes: 'הערות שלנו',
} as const satisfies Record<Exclude<keyof FundRow, 'row'>, string>;

type Field = keyof typeof FUNDS_HEADERS;

/** "Tomer connected since": a date cell (or an Excel day number) as its day; text as it is written. */
function connectedSince(value: unknown): string | null {
  if (value instanceof Date || typeof value === 'number') return calendarDate(value);
  return cellText(value);
}

/** The person rows of the funds tab given as a table (first row = headers). Rows without a firm are skipped. */
export function parseFundsTable(table: readonly (readonly unknown[])[]): FundRow[] {
  if (table.length === 0) throw new Error(`The sheet "${FUNDS_SHEET_NAME}" is empty.`);
  const header = table[0]!.map((cell) => cellText(cell) ?? '');
  const index = {} as Record<Field, number>;
  const missing: string[] = [];
  for (const [field, title] of Object.entries(FUNDS_HEADERS) as [Field, string][]) {
    const at = header.indexOf(title);
    if (at === -1) missing.push(title);
    if (header.lastIndexOf(title) !== at) throw new Error(`The sheet "${FUNDS_SHEET_NAME}" has two columns named "${title}".`);
    index[field] = at;
  }
  if (missing.length > 0) throw new Error(`The sheet "${FUNDS_SHEET_NAME}" has no column ${missing.map((m) => `"${m}"`).join(', ')}.`);

  const rows: FundRow[] = [];
  table.slice(1).forEach((cells, offset) => {
    const rowNumber = offset + 2;
    const raw = (field: Field) => cells[index[field]];
    const firm = cellText(raw('firm'));
    const name = cellText(raw('name'));
    if (firm === null) {
      if (name !== null) throw new Error(`Row ${rowNumber} (${name}) has a name but no firm.`);
      return;
    }
    if (name === null) throw new Error(`Row ${rowNumber} (${firm}) has a firm but no name.`);
    const status = cellText(raw('status'));
    if (status === null) throw new Error(`Row ${rowNumber} (${name}, ${firm}) has no status.`);
    let tomerSince: string | null;
    try {
      tomerSince = connectedSince(raw('tomerSince'));
    } catch (error) {
      throw new Error(`Row ${rowNumber} (${name}), column "${FUNDS_HEADERS.tomerSince}": ${(error as Error).message}.`);
    }
    rows.push({
      row: rowNumber, tier: cellText(raw('tier')), name, firm, type: cellText(raw('type')), role: cellText(raw('role')),
      angle: cellText(raw('angle')), beforeContacting: cellText(raw('beforeContacting')), tomerSince,
      linkedin: cellText(raw('linkedin')), email: cellText(raw('email')), owner: cellText(raw('owner')), status,
      notes: cellText(raw('notes')),
    });
  });
  return rows;
}

/** Reads the funds tab of an .xlsx file. The other sheets of the file are ignored. */
export async function readFundsFile(file: string): Promise<FundRow[]> {
  return parseFundsTable(await readSheetTable(file, FUNDS_SHEET_NAME));
}
