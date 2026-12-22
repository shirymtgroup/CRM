import { describe, expect, it } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { searchCompanies } from './api.ts';

describe('searchCompanies', () => {
  it('finds a name typed with a comma or brackets, and gives the wildcards no meaning', async () => {
    const { companies } = answerTables({ companies: ok([{ id: 7, name: 'Acme, Inc. (IL)' }]) });
    await searchCompanies(' Acme, Inc. (IL) ');
    expect(companies[0]?.calls).toContainEqual(['ilike', 'name', '%Acme, Inc. (IL)%']);
    await searchCompanies('50%*');
    expect(companies[1]?.calls).toContainEqual(['ilike', 'name', '%50__%']);
    await expect(searchCompanies('  ')).resolves.toEqual([]);
    expect(companies).toHaveLength(2);
  });
});
