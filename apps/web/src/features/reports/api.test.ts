import { describe, expect, it } from 'vitest';
import { todayUtc } from '@/shared/lib/days.ts';
import { runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { countsOf, periodRange, researchMetricsQuery, sumOf, topReason } from './api.ts';

describe('researchMetricsQuery', () => {
  it('asks the database for the range and reads its counts', async () => {
    fakeSupabase.rpc.mockResolvedValue({
      data: [{
        search_template_id: '4', code: 'JP1', name: 'Japan', owner_id: null, reviewed: 10, accepted: 4, acceptance_rate: '0.4', skip_reasons: { duplicate: 2, x: 'y' },
        reject_reasons: null, review_by_version: [{ version: 1, reviewed: 10, avg_review_seconds: 40 }, { bad: 1 }], avg_review_seconds: null, median_review_seconds: 30,
      }],
      error: null,
    });
    const options = researchMetricsQuery({ from: '2026-12-01', to: '2026-12-11' });
    expect(options.queryKey).toEqual(['leads', 'metrics', { from: '2026-12-01', to: '2026-12-11' }]);
    const [row] = await runQuery(options);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('research_metrics', { p_from: '2026-12-01', p_to: '2026-12-11' });
    expect(row).toMatchObject({
      search_template_id: 4, acceptance_rate: 0.4, skip_reasons: { duplicate: 2 }, reject_reasons: {},
      review_by_version: [{ version: 1, reviewed: 10, avg_review_seconds: 40 }], avg_review_seconds: null, median_review_seconds: 30,
    });
  });

  it('leaves the range to the database when none is given, and throws its message', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Only staff can read this.' } });
    await expect(runQuery(researchMetricsQuery())).rejects.toThrow('Only staff can read this.');
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('research_metrics', {});
  });
});

describe('periods and counts', () => {
  const now = new Date('2026-12-11T10:00:00Z');

  it('turns a period into days', () => {
    expect(todayUtc(now)).toBe('2026-12-11');
    expect(periodRange('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-11' });
    expect(periodRange('year', now)).toEqual({ from: '2026-01-01', to: '2026-12-11' });
    expect(periodRange('quarter', now)).toEqual({ from: '2026-09-13', to: '2026-12-11' });
  });

  it('sums counts and finds the most common reason', () => {
    expect(countsOf({ a: 1, b: 3 })).toEqual({ a: 1, b: 3 });
    expect(countsOf([1])).toEqual({});
    expect(sumOf({ a: 1, b: 3 })).toBe(4);
    expect(topReason({ a: 1, b: 3 })).toBe('b');
    expect(topReason({})).toBeNull();
  });
});
