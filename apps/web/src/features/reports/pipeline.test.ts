import { describe, expect, it } from 'vitest';
import { pipelineReport, reportMonths, splitBy, type PipelineLead } from './pipeline.ts';

const NOW = new Date('2026-12-14T09:00:00Z');
const OPTIONS = { now: NOW, staleDays: 14 };
let nextId = 1;

function lead(extra: Partial<PipelineLead> = {}): PipelineLead {
  return {
    id: nextId++, company_name: 'Arava Pumps', kind: 'company', business_need: 'A distributor', status: 'open', stage: 'approach', owner_id: 'shir', owner_name: 'Shir Cohen', country: 'India',
    industry: 'Water', deal_model: null, expected_usd: 0, revenue_usd: 0, started_at: '2026-10-01T00:00:00Z', closed_at: null, last_activity_at: '2026-12-13T09:00:00Z', ...extra,
  };
}
const won = (closed_at: string, revenue_usd: number, extra: Partial<PipelineLead> = {}) => lead({ status: 'won', stage: 'quote', closed_at, revenue_usd, ...extra });
const lost = (closed_at: string) => lead({ status: 'lost', closed_at });

describe('reportMonths', () => {
  it('is this month and the eleven before it, across the new year', () => {
    const months = reportMonths(new Date('2026-02-01T00:00:00Z'));
    expect(months).toHaveLength(12);
    expect([months[0], months[10], months[11]]).toEqual(['2025-03', '2026-01', '2026-02']);
  });
});

describe('pipelineReport', () => {
  it('adds up the open leads, whole and per stage, and leaves closed ones out', () => {
    const report = pipelineReport([
      lead({ expected_usd: 10_000 }), lead({ expected_usd: 5_000 }), lead({ stage: 'quote', expected_usd: 20_000 }), won('2026-12-01T00:00:00Z', 7_000, { expected_usd: 99_000 }),
    ], OPTIONS);
    expect(report.open).toEqual({ count: 3, value: 35_000 });
    expect(report.stages.find(({ stage }) => stage === 'approach')).toEqual({ stage: 'approach', count: 2, value: 15_000 });
    expect(report.stages.find(({ stage }) => stage === 'quote')).toEqual({ stage: 'quote', count: 1, value: 20_000 });
  });

  it('counts what was won in the twelve months, per month, and says how many have no amount', () => {
    const report = pipelineReport([
      won('2026-12-01T00:00:00Z', 30_000), won('2026-12-10T00:00:00Z', 0), won('2026-01-01T00:00:00Z', 4_000), won('2025-12-31T23:59:59Z', 50_000),
    ], OPTIONS);
    expect(report.won).toEqual({ count: 3, revenue: 34_000, withoutRevenue: 1 });
    expect(report.months.at(-1)).toEqual({ month: '2026-12', count: 2, revenue: 30_000 });
    expect(report.months[0]).toEqual({ month: '2026-01', count: 1, revenue: 4_000 });
  });

  it('gives no win rate and no forecast below ten closed leads', () => {
    const closed = [won('2026-12-01T00:00:00Z', 1), ...Array.from({ length: 8 }, () => lost('2026-11-01T00:00:00Z'))];
    expect(pipelineReport(closed, OPTIONS)).toMatchObject({ closed: 9, winRate: null, forecast: null });
    const enough = pipelineReport([...closed, lost('2026-11-02T00:00:00Z'), lead({ expected_usd: 50_000 })], OPTIONS);
    expect(enough).toMatchObject({ closed: 10, winRate: 0.1, forecast: 5_000 });
  });

  it('takes the middle time to win, so that one slow deal does not hide the rest', () => {
    const started_at = '2026-06-01T00:00:00Z';
    const slow = won('2026-12-01T00:00:00Z', 1, { started_at: '2025-12-01T00:00:00Z' });
    expect(pipelineReport([won('2026-06-11T00:00:00Z', 1, { started_at }), won('2026-06-21T00:00:00Z', 1, { started_at }), slow], OPTIONS).daysToWin).toBe(20);
    expect(pipelineReport([won('2026-06-11T00:00:00Z', 1, { started_at }), won('2026-06-21T00:00:00Z', 1, { started_at })], OPTIONS).daysToWin).toBe(15);
    expect(pipelineReport([lead()], OPTIONS).daysToWin).toBeNull();
  });

  it('lists open leads that went quiet, the most valuable first', () => {
    const quietSince = '2026-11-30T09:00:00Z';
    const report = pipelineReport([
      lead({ id: 101, expected_usd: 1_000, last_activity_at: quietSince }), lead({ id: 102, expected_usd: 9_000, last_activity_at: quietSince }),
      lead({ id: 103, expected_usd: 90_000, last_activity_at: '2026-11-30T09:00:01Z' }), won('2026-12-01T00:00:00Z', 1, { id: 104, last_activity_at: quietSince }),
    ], OPTIONS);
    expect(report.quiet.map(({ lead: { id }, days }) => [id, days])).toEqual([[102, 14], [101, 14]]);
  });
});

describe('splitBy', () => {
  it('groups by market whatever the letter case, the largest open value first', () => {
    const rows = splitBy([
      lead({ country: 'Japan', expected_usd: 5_000 }), lead({ country: 'India', expected_usd: 4_000 }), lead({ country: 'india ', expected_usd: 3_000 }),
      won('2026-12-01T00:00:00Z', 8_000, { country: 'India' }), lost('2026-11-01T00:00:00Z'), lost('2024-01-01T00:00:00Z'),
    ], 'market', NOW);
    expect(rows).toEqual([
      { key: 'india', name: 'India', open: 2, value: 7_000, won: 1, closed: 2, revenue: 8_000 },
      { key: 'japan', name: 'Japan', open: 1, value: 5_000, won: 0, closed: 0, revenue: 0 },
    ]);
  });

  it('keeps two people of one name apart, and leads without an owner together', () => {
    const rows = splitBy([lead({ owner_id: 'a', expected_usd: 2 }), lead({ owner_id: 'b', expected_usd: 1 }), lead({ owner_id: null, owner_name: null }), lead({ owner_id: null, owner_name: null })], 'owner', NOW);
    expect(rows.map(({ key, name, open }) => [key, name, open])).toEqual([['a', 'Shir Cohen', 1], ['b', 'Shir Cohen', 1], ['', null, 2]]);
  });
});
