// CSV for list imports and exports (RFC 4180): quoted fields, doubled quotes, CRLF, a leading byte-order mark.
// Ported from the old shared/csv.js (rule R-WL-26).

export type CsvDelimiter = ',' | ';' | '\t';
const DELIMITERS: readonly CsvDelimiter[] = [',', ';', '\t'];

/** The delimiter the header line uses most: comma, semicolon (European Excel) or tab. Comma when it has none. */
export function detectDelimiter(text: string): CsvDelimiter {
  const header = text.split(/\r?\n/, 1)[0] ?? '';
  let best: CsvDelimiter = ',';
  let most = 0;
  for (const delimiter of DELIMITERS) {
    const count = header.split(delimiter).length - 1;
    if (count > most) {
      best = delimiter;
      most = count;
    }
  }
  return best;
}

/**
 * CSV text as rows of trimmed cells. Quoted fields may hold the delimiter, line breaks and doubled quotes. A leading
 * byte-order mark is removed and fully empty lines are dropped. Without a delimiter it is detected from the header.
 */
export function parseCsv(text: string, delimiter: CsvDelimiter = detectDelimiter(text)): string[][] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((cells) => cells.map((value) => value.trim())).filter((cells) => cells.some((value) => value !== ''));
}

/** One CSV cell: quoted when it holds a comma, a quote or a line break. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A whole CSV text with CRLF line ends. */
export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string {
  return [header, ...rows].map((cells) => cells.map(csvCell).join(',')).join('\r\n');
}

export const CSV_ENCODINGS = ['utf-8', 'windows-1255'] as const;
export type CsvEncoding = (typeof CSV_ENCODINGS)[number];

/** The text of a file in the given encoding (Hebrew Excel saves CSV as windows-1255). */
export async function readTextFile(file: Blob, encoding: CsvEncoding = 'utf-8'): Promise<string> {
  return new TextDecoder(encoding).decode(await file.arrayBuffer());
}
