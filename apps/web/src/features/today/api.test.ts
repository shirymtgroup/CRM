import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { myPendingDraftsQuery } from './api.ts';

describe('myPendingDraftsQuery', () => {
  const draft = { id: 30, kind: 'first_approach', channel: 'email', subject: 'Hello', created_at: '2026-12-08T08:00:00+00:00', lead_id: 1, company: { id: 7, name: 'Arava' }, contact: null };

  it('counts my pending drafts and lists the oldest five', async () => {
    const { drafts } = answerTables({ drafts: ok([draft], 9) });
    const options = myPendingDraftsQuery({ userId: 'u1' });
    expect(options.queryKey).toEqual(['drafts', 'pending', 'u1']);
    await expect(runQuery(options)).resolves.toEqual({ count: 9, items: [draft] });
    expect(drafts[0]?.calls).toEqual([
      ['select', 'id, kind, channel, subject, created_at, lead_id, company:companies(id, name), contact:contacts(id, full_name)', { count: 'exact' }],
      ['eq', 'status', 'pending'], ['eq', 'created_by', 'u1'], ['order', 'created_at'], ['limit', 5],
    ]);
  });

  it('counts the rows it got when the answer carries no count, and throws what Supabase reports', async () => {
    answerTables({ drafts: ok([draft]) });
    await expect(runQuery(myPendingDraftsQuery({ userId: 'u1' }))).resolves.toEqual({ count: 1, items: [draft] });
    answerTables({ drafts: failed('permission denied for table drafts') });
    await expect(runQuery(myPendingDraftsQuery({ userId: 'u1' }))).rejects.toThrow('permission denied for table drafts');
  });
});
