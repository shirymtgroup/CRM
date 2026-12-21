import { describe, expect, it } from 'vitest';
import { answerRpc, queueRow, rpcOk } from '@/test/outreachDrafts.ts';
import { runQuery } from '@/test/fakeQuery.ts';
import { WAITING_STATUSES, outreachQueueQuery } from '@/features/outreach/index.ts';
import { myPendingDraftsQuery } from './api.ts';

describe('myPendingDraftsQuery', () => {
  it('counts what Outreach lists under Mine to approve: on my leads, or mine on a lead nobody owns', async () => {
    answerRpc({ outreach_queue: rpcOk([
      queueRow({ draft_id: 30, lead_id: 1 }), queueRow({ draft_id: 31, lead_id: null, lead_owner_id: null }),
      queueRow({ draft_id: 32, lead_owner_id: 'u2' }), queueRow({ draft_id: 33, lead_owner_id: null, created_by: 'u2' }), queueRow({ draft_id: 34, status: 'approved' }),
    ]) });
    const options = myPendingDraftsQuery({ userId: 'u1' });
    // The same read as the badge, so they cannot disagree.
    expect(options.queryKey).toEqual(outreachQueueQuery(WAITING_STATUSES).queryKey);
    expect((await runQuery(options)).map((draft) => draft.id)).toEqual([30, 31]);
  });

  it('throws what Supabase reports', async () => {
    answerRpc({ outreach_queue: { data: null, error: { message: 'permission denied for function outreach_queue' } } });
    await expect(runQuery(myPendingDraftsQuery({ userId: 'u1' }))).rejects.toThrow('permission denied for function outreach_queue');
  });
});
