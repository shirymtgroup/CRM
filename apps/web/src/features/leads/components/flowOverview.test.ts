import { describe, expect, it } from 'vitest';
import { assembleBoard, followupSettings } from '@/features/flow/index.ts';
import { FLOW_NOW, FLOW_ROWS, FLOW_SETTINGS, flowRow } from '@/test/flowRows.ts';
import { applyFilters, readFilters, readView } from './flowFilters.ts';
import { hasGap, listHref, overviewOf } from './flowOverview.ts';

const TODAY = '2026-12-09';
const EXTRA = [
  flowRow(6, 'Tavor', { approach_step: 'linkedin_sent', owner_id: 'u2', owner: { display_name: 'Dana' } }, { kind: 'fund' }),
  flowRow(7, 'Yarkon', { stage: 'quote' }),
];
const CARDS = assembleBoard([...FLOW_ROWS, ...EXTRA], followupSettings(FLOW_SETTINGS), FLOW_NOW);
const counts = (rows: readonly { key: string; count: number }[]) => Object.fromEntries(rows.map((row) => [row.key, row.count]));

describe('overviewOf', () => {
  const overview = overviewOf(CARDS, TODAY);

  it('R-FLOW-18: counts the open leads by status, in the order of the work; not those in review or closed', () => {
    expect(overview.total).toBe(5);
    expect(overview.statuses.map((row) => [row.key, row.count])).toEqual([['not_started', 3], ['linkedin_sent', 1], ['proposal', 1]]);
    expect(overview.statuses[1]).toMatchObject({ companies: 0, funds: 1, owners: [{ name: 'Dana', count: 1 }] });
  });

  it('R-FLOW-18: names what is missing, the largest first', () => {
    expect(counts(overview.gaps)).toEqual({ no_date: 3, not_approached: 2, not_logged: 1, no_email: 1, overdue: 1 });
    expect(overview.gaps[0]?.key).toBe('no_date');
    expect(overview.gaps[1]?.owners).toEqual([{ name: 'Shir', count: 1 }, { name: 'Dana', count: 1 }]);
  });

  it('counts every open lead once by its next action', () => {
    expect(overview.next.reduce((sum, row) => sum + row.count, 0)).toBe(overview.total);
  });

  it('a row links to the table with exactly the leads it counts', () => {
    for (const [filter, rows] of [['status', overview.statuses], ['gap', overview.gaps], ['next', overview.next]] as const) {
      for (const row of rows) {
        const params = new URL(listHref(new URLSearchParams(), filter, row.key), 'http://crm.test').searchParams;
        expect(readView(params)).toBe('table');
        expect(applyFilters(CARDS, readFilters(params), 'u1', TODAY)).toHaveLength(row.count);
      }
    }
  });
});

describe('hasGap', () => {
  it('a lead in review misses nothing yet', () => {
    const negev = CARDS.find((card) => card.company_name === 'Negev');
    expect(negev && hasGap(negev, 'no_email', TODAY)).toBe(false);
  });
});

describe('readView and listHref', () => {
  it('opens a bare address on the overview, and a link with filters on the table', () => {
    expect(readView(new URLSearchParams())).toBe('overview');
    expect(readView(new URLSearchParams('step=approved&needs=all'))).toBe('table');
    expect(readView(new URLSearchParams('view=overview&kind=fund'))).toBe('overview');
    expect(readView(new URLSearchParams('view=nonsense'))).toBe('table');
  });

  it('keeps the filters of the overview', () => {
    expect(listHref(new URLSearchParams('view=overview&kind=fund&owner=u2&peek=3'), 'gap', 'no_date'))
      .toBe('/flow?view=table&needs=all&gap=no_date&kind=fund&owner=u2');
  });
});
