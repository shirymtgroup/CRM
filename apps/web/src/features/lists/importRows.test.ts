import { describe, expect, it } from 'vitest';
import { parseCsv } from '@/shared/lib/csv.ts';
import { SHEPHA_TARGETS, WATCH_TARGETS, cardColumnsOf, chunks, guessMapping, readShephaRows, readWatchRows } from './importRows.ts';

describe('guessMapping', () => {
  it('takes the exact export headers first, so a person column is not taken for the company', () => {
    expect(guessMapping(['First Name', 'Last Name', 'Company Name', 'Country', 'Company Country', 'Website', 'Notes'], WATCH_TARGETS))
      .toEqual({ name: 2, website: 5, country: 3, notes: 6 });
  });

  it('guesses from telling words, in Hebrew too', () => {
    expect(guessMapping(['שם החברה', 'אתר', 'מדינה', 'הערות'], WATCH_TARGETS)).toEqual({ name: 0, website: 1, country: 2, notes: 3 });
    expect(guessMapping(['Organisation title', 'Homepage URL'], WATCH_TARGETS)).toEqual({ name: null, website: 1, country: null, notes: null });
  });

  it('finds the registry number of SHEPHA’s file', () => {
    expect(guessMapping(['Company', 'Registry number', 'Note'], SHEPHA_TARGETS)).toEqual({ name: 0, website: null, registry_number: 1, note: 2 });
  });
});

describe('readWatchRows', () => {
  const csv = parseCsv([
    'Company,Website,Country,Notes,Evidence URL,Deal stage',
    'Arava Water,arava.co.il,Israel,,https://example.com/a,meeting',
    ',nameless.com,,,,',
    'Bad Site,not a site,,,,',
    ',,,,,',
    `"Long, Ltd",,Japan,"${'n'.repeat(10)}",,`,
  ].join('\n'));
  const mapping = guessMapping(csv[0] ?? [], WATCH_TARGETS);

  it('keeps good rows with their card columns and gives the line of each bad one', () => {
    const rows = readWatchRows(csv, mapping);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({
      line: 2, problem: null,
      row: { name: 'Arava Water', website: 'arava.co.il', country: 'Israel', notes: null, card_data: { 'Evidence URL': 'https://example.com/a' } },
    });
    expect(rows[1]).toEqual({ line: 3, problem: { problem: 'noName' }, row: null });
    expect(rows[2]).toEqual({ line: 4, problem: { problem: 'website', value: 'not a site' }, row: null });
    expect(rows[3]?.row).toMatchObject({ name: 'Long, Ltd', country: 'Japan', card_data: null });
  });

  it('leaves progress columns out and says which', () => {
    expect(cardColumnsOf(csv[0] ?? [])).toEqual({ card: [['Evidence URL', 4]], progress: ['Deal stage'] });
  });

  it('refuses a cell longer than the database takes', () => {
    const rows = readWatchRows([['Company'], ['x'.repeat(201)]], { name: 0, website: null, country: null, notes: null });
    expect(rows[0]?.problem).toEqual({ problem: 'tooLong', field: 'name', max: 200 });
  });
});

describe('readShephaRows', () => {
  it('reads name, website, registry number and note', () => {
    const rows = readShephaRows([['Name', 'Registry number'], ['Negev Foods', '51-123'], ['', '1']], { name: 0, website: null, registry_number: 1, note: null });
    expect(rows).toEqual([
      { line: 2, problem: null, row: { name: 'Negev Foods', website: null, registry_number: '51-123', note: null } },
      { line: 3, problem: { problem: 'noName' }, row: null },
    ]);
  });
});

describe('chunks', () => {
  it('splits rows into requests', () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([], 2)).toEqual([]);
  });
});
