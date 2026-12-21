import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { isReviewView, reviewCountQuery, reviewQueueQuery } from './api.ts';

describe('review reads', () => {
  it('reads the leads of a view with their evidence', async () => {
    const { leads } = answerTables({ leads: ok([{ id: 1, flags: [], unknowns: [], version: null, company: { id: 7, excluded: [] } }]) });
    const options = reviewQueueQuery('review');
    expect(options.queryKey).toEqual(['leads', 'review', 'review']);
    await expect(runQuery(options)).resolves.toHaveLength(1);
    expect(leads[0]?.calls).toContainEqual(['in', 'status', ['needs_review', 'manual_assignment']]);
    expect(leads[0]?.calls).toContainEqual(['limit', 300]);
    answerTables({ leads: ok([]) });
    await runQuery(reviewQueueQuery('deferred'));
  });

  it('counts the leads waiting for me or for an owner', async () => {
    const { leads } = answerTables({ leads: ok([{ id: 1, company: { excluded: [] } }, { id: 2, company: { excluded: [{ kind: 'shepha' }] } }]) });
    await expect(runQuery(reviewCountQuery('u1'))).resolves.toBe(2);
    expect(leads[0]?.calls.slice(1)).toEqual([
      ['in', 'status', ['needs_review', 'manual_assignment']], ['or', 'owner_id.eq.u1,owner_id.is.null'], ['order', 'id', { ascending: false }], ['limit', 300],
    ]);
    answerTables({ leads: failed('denied') });
    await expect(runQuery(reviewCountQuery('u1'))).rejects.toThrow('denied');
  });

  it('asks for no decision on a company YMT excluded, but keeps its rejected leads (R-EXC-05)', async () => {
    const lead = (id: number, kinds: string[]) => ({ id, flags: [], unknowns: [], version: null, company: { id, excluded: kinds.map((kind) => ({ id: 1, kind })) } });
    const ids = async (view: 'review' | 'verify' | 'deferred' | 'rejected') => (await runQuery(reviewQueueQuery(view))).map(({ id }) => id);
    answerTables({ leads: ok([lead(1, []), lead(2, ['company'])]) });
    expect([await ids('review'), await ids('verify'), await ids('deferred'), await ids('rejected')]).toEqual([[1], [1], [1], [1, 2]]);
    await expect(runQuery(reviewCountQuery('u1'))).resolves.toBe(1);
  });

  it('knows the views', () => {
    expect(isReviewView('verify')).toBe(true);
    expect(isReviewView('accepted')).toBe(false);
    expect(isReviewView(null)).toBe(false);
  });
});
