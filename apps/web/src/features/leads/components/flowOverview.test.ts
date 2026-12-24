import { describe, expect, it } from 'vitest';
import { assembleBoard, followupSettings } from '@/features/flow/index.ts';
import { FLOW_NOW, FLOW_ROWS, FLOW_SETTINGS, flowRow } from '@/test/flowRows.ts';
import { applyFilters, readFilters, readView } from './flowFilters.ts';
import { chosenCards, hasGap, overviewChoice, overviewOf } from './flowOverview.ts';

const TODAY = '2026-12-09';
const EXTRA = [
  flowRow(6, 'Tavor', { approach_step: 'linkedin_sent', owner_id: 'u2', owner: { display_name: 'Dana' } }, { kind: 'fund' }),
  flowRow(7, 'Yarkon', { stage: 'quote' }),
];
const CARDS = assembleBoard([...FLOW_ROWS, ...EXTRA], followupSettings(FLOW_SETTINGS), FLOW_NOW);
const counts = (rows: readonly { key: string; cards: readonly unknown[] }[]) => Object.fromEntries(rows.map((row) => [row.key, row.cards.length]));
const names = (cards: readonly { company_name: string }[]) => cards.map((card) => card.company_name);

describe('overviewOf', () => {
  const overview = overviewOf(CARDS, TODAY, 'en');

  it('R-FLOW-18: counts the open leads by status, in the order of the work; not those in review or closed', () => {
    expect(overview.total).toBe(5);
    expect(overview.statuses.map((row) => [row.key, row.cards.length])).toEqual([
      ['not_started', 3], ['invite_sent', 0], ['invite_accepted', 0], ['linkedin_sent', 1], ['email_sent', 0], ['reminder_sent', 0], ['meeting', 0], ['proposal', 1],
    ]);
    expect(overview.statuses.reduce((sum, row) => sum + row.cards.length, 0)).toBe(overview.total);
  });

  it('says how many each person owns, everyone in the same order', () => {
    expect(overview.statuses[0]?.owners).toEqual([{ name: 'Dana', count: 1 }, { name: 'Shir', count: 2 }]);
    expect(overview.statuses[3]?.owners).toEqual([{ name: 'Dana', count: 1 }, { name: 'Shir', count: 0 }]);
  });

  it('R-FLOW-18: names what is missing, and leaves out what no lead misses', () => {
    expect(counts(overview.gaps)).toEqual({ not_logged: 1, no_date: 3, overdue: 1 });
    expect(overviewOf(CARDS.filter((card) => card.company_name === 'Galil'), TODAY, 'en').gaps).toEqual([]);
  });

  it('R-FLOW-18: the table with the same filter shows exactly the leads a count counts', () => {
    for (const [filter, rows] of [['status', overview.statuses], ['gap', overview.gaps]] as const) {
      for (const row of rows) {
        const found = applyFilters(CARDS, readFilters(new URLSearchParams({ needs: 'all', [filter]: row.key })), 'u1', TODAY);
        expect(found.filter((card) => card.status === 'open')).toHaveLength(row.cards.length);
      }
    }
  });
});

describe('overviewChoice and chosenCards', () => {
  const overview = overviewOf(CARDS, TODAY, 'en');

  it('opens on the status with the most leads, and follows the address', () => {
    expect(overviewChoice(overview, { status: null, gap: null })).toEqual({ by: 'status', key: 'not_started' });
    expect(overviewChoice(overview, { status: 'meeting', gap: null })).toEqual({ by: 'status', key: 'meeting' });
    expect(overviewChoice(overview, { status: 'meeting', gap: 'overdue' })).toEqual({ by: 'gap', key: 'overdue' });
    // Not a status of an open lead.
    expect(overviewChoice(overview, { status: 'won', gap: null })).toEqual({ by: 'status', key: 'not_started' });
    const later = overviewOf(CARDS.filter((card) => card.company_name === 'Yarkon'), TODAY, 'en');
    expect(overviewChoice(later, { status: null, gap: null }).key).toBe('proposal');
  });

  it('lists companies before funds, the nearest date first and those without a date last', () => {
    const [arava, ...others] = names(chosenCards(overview, { by: 'status', key: 'not_started' }, 'en'));
    expect(arava).toBe('Arava');
    expect(others).toHaveLength(2);
    expect(names(chosenCards(overview, { by: 'gap', key: 'no_date' }, 'en')).at(-1)).toBe('Tavor');
    expect(chosenCards(overview, { by: 'status', key: 'meeting' }, 'en')).toEqual([]);
  });
});

describe('hasGap', () => {
  it('a lead in review misses nothing yet', () => {
    const negev = CARDS.find((card) => card.company_name === 'Negev');
    expect(negev && hasGap(negev, 'no_date', TODAY)).toBe(false);
  });
});

describe('readView', () => {
  it('opens a bare address on the overview, and a link with filters on the table', () => {
    expect(readView(new URLSearchParams())).toBe('overview');
    expect(readView(new URLSearchParams('step=approved&needs=all'))).toBe('table');
    expect(readView(new URLSearchParams('view=overview&kind=fund'))).toBe('overview');
    expect(readView(new URLSearchParams('view=nonsense'))).toBe('table');
  });
});
