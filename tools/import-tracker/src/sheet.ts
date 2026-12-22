// Reads the tracker sheet ("חברות") into plain rows. Columns are found by their header text, never by position.
// Dates are calendar dates in Israel ("YYYY-MM-DD"): a date cell is never shifted by a day.
import { createRequire } from 'node:module';

/** One company row of the sheet, trimmed; empty cells are null. */
export interface TrackerRow {
  /** The row number in the sheet (the header is row 1). */
  row: number;
  name: string;
  status: string;
  response: string | null;
  contactName: string | null;
  jobTitle: string | null;
  email: string | null;
  phone: string | null;
  linkedin: string | null;
  otherContacts: string | null;
  lastTouch: string | null;
  touches: number;
  nextStep: string | null;
  nextStepDate: string | null;
  segment: string | null;
  website: string | null;
  description: string | null;
  source: string | null;
  addedOn: string | null;
  closeReason: string | null;
  notes: string | null;
  owner: string | null;
  mandate: string | null;
  reapproach: string | null;
  originalDisqualification: string | null;
}

export const SHEET_NAME = 'חברות';

/** Header text of each field. */
export const HEADERS = {
  name: 'חברה', status: 'סטטוס', response: 'תגובה', contactName: 'איש קשר ראשי', jobTitle: 'תפקיד', email: 'מייל',
  phone: 'טלפון', linkedin: 'לינקדין', otherContacts: 'אנשי קשר נוספים', lastTouch: 'נגיעה אחרונה', touches: 'נגיעות',
  nextStep: 'צעד הבא', nextStepDate: 'תאריך צעד הבא', segment: 'סגמנט', website: 'אתר', description: 'מה החברה עושה',
  source: 'מקור', addedOn: 'נוספה בתאריך', closeReason: 'סיבת סגירה', notes: 'הערות', owner: 'אחראי', mandate: 'מנדט',
  reapproach: 'פנייה מחדש', originalDisqualification: 'סיבת הפסילה המקורית',
} as const satisfies Record<Exclude<keyof TrackerRow, 'row'>, string>;

const DATE_FIELDS = new Set(['lastTouch', 'nextStepDate', 'addedOn']);

const israelDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' });

const validDay = (year: number, month: number, day: number): string | null => {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

/**
 * A cell as a calendar date "YYYY-MM-DD", or null when empty. A Date is read as the day it is in Israel, which is the
 * same day whether the reader made it at midnight UTC (read-excel-file does) or at midnight Israel time. Strings may be
 * "YYYY-MM-DD" (with or without a time after it) or "D/M/YYYY" / "D.M.YYYY"; a number is an Excel day serial.
 * Throws on anything else, so a bad date is never guessed.
 */
export function calendarDate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error('an invalid date');
    return israelDay.format(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 1) throw new Error(`the number ${value} is not a date`);
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86_400_000);
    return date.toISOString().slice(0, 10);
  }
  const text = String(value).trim();
  if (text === '') return null;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  if (match) {
    const day = validDay(Number(match[1]), Number(match[2]), Number(match[3]));
    if (day) return day;
  }
  match = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(text);
  if (match) {
    const day = validDay(Number(match[3]), Number(match[2]), Number(match[1]));
    if (day) return day;
  }
  throw new Error(`"${text}" is not a date`);
}

export const cellText = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const text = (value instanceof Date ? value.toISOString().slice(0, 10) : String(value)).replace(/\u0000/g, '').trim();
  return text === '' ? null : text;
};

/** The company rows of a sheet given as a table (first row = headers). Rows without a company name are skipped. */
export function parseTrackerTable(table: readonly (readonly unknown[])[]): TrackerRow[] {
  const [headerRow] = table;
  if (headerRow === undefined) throw new Error(`The sheet "${SHEET_NAME}" is empty.`);
  const header = headerRow.map((cell) => cellText(cell) ?? '');
  const index = {} as Record<keyof typeof HEADERS, number>;
  const missing: string[] = [];
  for (const [field, title] of Object.entries(HEADERS) as [keyof typeof HEADERS, string][]) {
    const at = header.indexOf(title);
    if (at === -1) missing.push(title);
    if (header.lastIndexOf(title) !== at) throw new Error(`The sheet has two columns named "${title}".`);
    index[field] = at;
  }
  if (missing.length > 0) throw new Error(`The sheet "${SHEET_NAME}" has no column ${missing.map((m) => `"${m}"`).join(', ')}.`);

  const rows: TrackerRow[] = [];
  table.slice(1).forEach((cells, offset) => {
    const rowNumber = offset + 2;
    const raw = (field: keyof typeof HEADERS) => cells[index[field]];
    const name = cellText(raw('name'));
    if (name === null) return;
    const row = { row: rowNumber } as TrackerRow;
    for (const field of Object.keys(HEADERS) as (keyof typeof HEADERS)[]) {
      if (DATE_FIELDS.has(field)) {
        try {
          (row as unknown as Record<string, unknown>)[field] = calendarDate(raw(field));
        } catch (error) {
          throw new Error(`Row ${rowNumber} (${name}), column "${HEADERS[field]}": ${(error as Error).message}.`);
        }
      } else if (field === 'touches') {
        const text = cellText(raw(field));
        const count = text === null ? 0 : Number(text);
        if (!Number.isInteger(count) || count < 0) throw new Error(`Row ${rowNumber} (${name}), column "${HEADERS.touches}": "${text}" is not a count.`);
        row.touches = count;
      } else {
        (row as unknown as Record<string, unknown>)[field] = cellText(raw(field));
      }
    }
    row.name = name;
    if (row.status === null) throw new Error(`Row ${rowNumber} (${name}) has no status.`);
    rows.push(row);
  });
  return rows;
}

/** Reads the tracker sheet of an .xlsx file. The other sheets of the file are ignored. */
export async function readTrackerFile(file: string): Promise<TrackerRow[]> {
  const require = createRequire(import.meta.url);
  const readXlsx = require('read-excel-file/node') as { default: (input: string) => Promise<{ sheet: string; data: unknown[][] }[]> };
  const sheets = await readXlsx.default(file);
  const sheet = sheets.find((s) => s.sheet === SHEET_NAME);
  if (!sheet) throw new Error(`${file} has no sheet named "${SHEET_NAME}" (it has: ${sheets.map((s) => s.sheet).join(', ')}).`);
  return parseTrackerTable(sheet.data);
}

/** The cells of one sheet of an .xlsx file, as read-excel-file gives them. Throws when the file has no such sheet. */
export async function readSheetTable(file: string, sheetName: string): Promise<unknown[][]> {
  const require = createRequire(import.meta.url);
  const readXlsx = require('read-excel-file/node') as { default: (input: string) => Promise<{ sheet: string; data: unknown[][] }[]> };
  const sheets = await readXlsx.default(file);
  const sheet = sheets.find((s) => s.sheet === sheetName);
  if (!sheet) throw new Error(`${file} has no sheet named "${sheetName}" (it has: ${sheets.map((s) => s.sheet).join(', ')}).`);
  return sheet.data;
}
