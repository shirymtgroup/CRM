import { describe, expect, it } from 'vitest';
import { DANA, OFFERINGS, SHIR, reviewLead } from '@/test/reviewLeads.ts';
import { NONE, NO_FILTERS, filterChoices, filterQueue, hasFilters, nextAfter, orderQueue, scoreQueue } from './queue.ts';

const NOW = new Date('2026-12-10T09:00:00Z');
const ids = (entries: { lead: { id: number } }[]) => entries.map((entry) => entry.lead.id);

describe('the review queue', () => {
  const strong = reviewLead({ id: 1 });
  const noTrigger = reviewLead({ id: 2, trigger_kind: 'none', subsector_fit: 'priority' });
  const weaker = reviewLead({ id: 3, subsector_fit: 'unknown' });
  const unconfirmed = reviewLead({ id: 4, evidence_check: 'not_confirmed' });
  const tie = reviewLead({ id: 0 });
  const entries = scoreQueue([noTrigger, unconfirmed, weaker, strong, tie], OFFERINGS, NOW);

  it('puts unconfirmed quotes last, a trigger first, then the higher score, then the older id', () => {
    expect(ids(orderQueue(entries, 'review'))).toEqual([0, 1, 3, 2, 4]);
  });

  it('orders deferred and rejected leads by the latest decision', () => {
    const decided = scoreQueue([
      reviewLead({ id: 5, decided_at: '2026-12-01T09:00:00Z' }), reviewLead({ id: 6, decided_at: '2026-12-05T09:00:00Z' }), reviewLead({ id: 7, decided_at: null }),
    ], OFFERINGS, NOW);
    expect(ids(orderQueue(decided, 'rejected'))).toEqual([6, 5, 7]);
  });

  it('filters by scope, owner, template, market and flag', () => {
    const list = scoreQueue([
      reviewLead({ id: 1 }),
      reviewLead({ id: 2, owner_id: DANA.id, owner: DANA, target_country: 'Japan', flags: ['weak_evidence'] }),
      reviewLead({ id: 3, owner_id: null, owner: null, template: null }),
    ], OFFERINGS, NOW);
    expect(ids(filterQueue(list, NO_FILTERS, SHIR.id))).toEqual([1, 2, 3]);
    expect(ids(filterQueue(list, { ...NO_FILTERS, scope: 'mine' }, SHIR.id))).toEqual([1]);
    expect(ids(filterQueue(list, { ...NO_FILTERS, owner: NONE }, SHIR.id))).toEqual([3]);
    expect(ids(filterQueue(list, { ...NO_FILTERS, owner: DANA.id }, SHIR.id))).toEqual([2]);
    expect(ids(filterQueue(list, { ...NO_FILTERS, template: NONE }, SHIR.id))).toEqual([3]);
    expect(ids(filterQueue(list, { ...NO_FILTERS, template: '2' }, SHIR.id))).toEqual([1, 2]);
    expect(ids(filterQueue(list, { ...NO_FILTERS, market: 'japan' }, SHIR.id))).toEqual([2]);
    expect(ids(filterQueue(list, { ...NO_FILTERS, flag: 'weak_evidence' }, SHIR.id))).toEqual([2]);
    expect(hasFilters(NO_FILTERS)).toBe(false);
    expect(hasFilters({ ...NO_FILTERS, market: 'India' })).toBe(true);
    expect(filterChoices(list)).toEqual({
      owners: [{ id: DANA.id, name: 'Dana' }, { id: SHIR.id, name: 'Shir' }], ownerless: true,
      templates: [{ id: '2', code: 'IN-WATER' }], templateless: true, markets: ['India', 'Japan'], flags: ['weak_evidence'],
    });
  });

  it('picks the next lead after one leaves, else the one before', () => {
    const list = scoreQueue([reviewLead({ id: 1 }), reviewLead({ id: 2 }), reviewLead({ id: 3 })], OFFERINGS, NOW);
    expect(nextAfter(list, 2)).toBe(3);
    expect(nextAfter(list, 3)).toBe(2);
    expect(nextAfter(list, 9)).toBe(1);
    expect(nextAfter(list.slice(0, 1), 1)).toBeNull();
  });
});
