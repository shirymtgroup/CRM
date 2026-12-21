import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { myPendingDraftsQuery } from './api.ts';

describe('myPendingDraftsQuery', () => {
  it('reads my pending drafts with the lead each is for', async () => {
    const { drafts } = answerTables({ drafts: ok([{ id: 30, lead_id: 1 }, { id: 31, lead_id: null }]) });
    const options = myPendingDraftsQuery({ userId: 'u1' });
    expect(options.queryKey).toEqual(['drafts', 'pending', 'u1']);
    await expect(runQuery(options)).resolves.toEqual([{ id: 30, lead_id: 1 }, { id: 31, lead_id: null }]);
    expect(drafts[0]?.calls).toEqual(expect.arrayContaining([['select', 'id, lead_id'], ['eq', 'status', 'pending'], ['eq', 'created_by', 'u1']]));
  });

  it('throws what Supabase reports', async () => {
    answerTables({ drafts: failed('permission denied for table drafts') });
    await expect(runQuery(myPendingDraftsQuery({ userId: 'u1' }))).rejects.toThrow('permission denied for table drafts');
  });
});
