import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok } from '@/test/fakeQuery.ts';
import { readMarkets, saveCompanyMarket } from './api.ts';

describe('readMarkets', () => {
  it('keeps the known markets with a known status and fit, and nothing else', () => {
    expect(readMarkets({
      india: { status: 'distributor', fit: 'fit', note: 'Two offices', source_url: 'https://example.com', checked_at: '2026-12-01T00:00:00.000Z' },
      japan: { status: 'sleeping', fit: 'fit' },
      china: 'yes',
      mars: { status: 'distributor', fit: 'fit' },
      thailand_vietnam: { status: 'not_active', fit: 'no_fit', note: 3 },
    })).toEqual({
      india: { status: 'distributor', fit: 'fit', note: 'Two offices', source_url: 'https://example.com', checked_at: '2026-12-01T00:00:00.000Z' },
      thailand_vietnam: { status: 'not_active', fit: 'no_fit', note: null, source_url: null, checked_at: null },
    });
    expect(readMarkets(null)).toEqual({});
    expect(readMarkets([])).toEqual({});
  });
});

describe('saveCompanyMarket', () => {
  const japan = { status: 'not_active', fit: 'no_fit', note: null, source_url: null, checked_at: null } as const;
  const india = { status: 'distributor', fit: 'fit', note: 'old', source_url: 'https://example.com/india', checked_at: '2026-01-01T00:00:00.000Z' } as const;

  it("replaces the market's entry on the company, keeps its source and the other markets as they are stored now", async () => {
    const stored = { id: 7, markets: { india, japan } };
    const { companies } = answerTables({ companies: ok(stored) });
    await expect(saveCompanyMarket(7, { market: 'india', status: 'exploring', fit: 'fit', note: '  ' })).resolves.toEqual(stored);
    const [read, query] = companies;
    expect(read?.calls).toEqual([['select', 'markets'], ['eq', 'id', 7], ['single']]);
    expect(query?.calls.slice(1)).toEqual([['eq', 'id', 7], ['select'], ['single']]);
    expect(query?.argsOf('update')).toEqual([{
      markets: {
        japan,
        india: { status: 'exploring', fit: 'fit', note: null, source_url: 'https://example.com/india', checked_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/) },
      },
    }]);
  });

  it('adds a market that was not known, with its trimmed note and no source', async () => {
    const { companies } = answerTables({ companies: ok({ id: 7, markets: {} }) });
    await saveCompanyMarket(7, { market: 'china', status: 'unknown', fit: 'unknown', note: ' asked ' });
    expect(companies[1]?.argsOf('update')).toEqual([{ markets: { china: expect.objectContaining({ note: 'asked', source_url: null }) } }]);
  });

  it('throws what the database refuses', async () => {
    answerTables({ companies: failed('violates check constraint') });
    await expect(saveCompanyMarket(7, { market: 'india', status: 'exploring', fit: 'fit' })).rejects.toThrow('check constraint');
  });
});
