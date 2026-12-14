import { describe, expect, it } from 'vitest';
import { csvCell, detectDelimiter, parseCsv, readTextFile, toCsv } from './csv.ts';

describe('detectDelimiter', () => {
  it('picks the delimiter the header line uses most', () => {
    expect(detectDelimiter('name,website,country\na;b;c;d')).toBe(',');
    expect(detectDelimiter('name;website;country\r\nx')).toBe(';');
    expect(detectDelimiter('name\twebsite')).toBe('\t');
  });

  it('falls back to a comma when the header has none', () => {
    expect(detectDelimiter('name')).toBe(',');
    expect(detectDelimiter('')).toBe(',');
  });
});

describe('parseCsv', () => {
  it('reads quoted fields with delimiters, line breaks and doubled quotes', () => {
    expect(parseCsv('name,notes\n"Arava, Ltd","Says ""hi""\non two lines"\n')).toEqual([
      ['name', 'notes'],
      ['Arava, Ltd', 'Says "hi"\non two lines'],
    ]);
  });

  it('removes a byte-order mark, trims cells, keeps empty cells and drops empty lines', () => {
    expect(parseCsv('﻿name;site\r\n  Galil ; \r\n\r\n;;\r\nMor;mor.co.il')).toEqual([
      ['name', 'site'],
      ['Galil', ''],
      ['Mor', 'mor.co.il'],
    ]);
  });

  it('detects the delimiter when none is given, and reads Hebrew', () => {
    expect(parseCsv('שם\tאתר\nאגרו\tagro.co.il')).toEqual([['שם', 'אתר'], ['אגרו', 'agro.co.il']]);
  });

  it('keeps a last line without a line break, and gives nothing for empty text', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('')).toEqual([]);
  });
});

describe('toCsv', () => {
  it('quotes only what needs it and joins lines with CRLF', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "x"')).toBe('"say ""x"""');
    expect(csvCell(null)).toBe('');
    expect(toCsv(['name', 'count'], [['Arava, Ltd', 3], ['Mor', null]])).toBe('name,count\r\n"Arava, Ltd",3\r\nMor,');
  });

  it('round-trips through parseCsv', () => {
    const rows = [['name', 'note'], ['A "quoted", name', 'line\nbreak']];
    expect(parseCsv(toCsv(rows[0] ?? [], rows.slice(1)))).toEqual(rows);
  });
});

describe('readTextFile', () => {
  it('decodes UTF-8 and the Hebrew Windows encoding', async () => {
    expect(await readTextFile(new Blob(['שלום']))).toBe('שלום');
    // "של" in windows-1255: shin 0xF9, lamed 0xEC.
    expect(await readTextFile(new Blob([new Uint8Array([0xf9, 0xec])]), 'windows-1255')).toBe('של');
  });
});
