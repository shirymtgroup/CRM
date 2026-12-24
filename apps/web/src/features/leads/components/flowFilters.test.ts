import { describe, expect, it } from 'vitest';
import { addDays, dayOf } from '@/shared/lib/days.ts';
import { FLOW_NOW, FLOW_ROWS, FLOW_SETTINGS } from '@/test/flowRows.ts';
import { assembleBoard, followupSettings } from '@/features/flow/index.ts';
import { applyFilters, filterChoices, isFiltered, needsPerson, readFilters, sortCards } from './flowFilters.ts';
import { actionTarget, daysAtStep, flowGroupOf, isOverdueCard, shortDay } from '@/features/flow/components/flowText.ts';

const CARDS = assembleBoard(FLOW_ROWS, followupSettings(FLOW_SETTINGS), FLOW_NOW);
const TODAY = '2026-12-09';
const names = (cards: readonly { company_name: string }[]) => cards.map((card) => card.company_name);
const filters = (query = '') => readFilters(new URLSearchParams(query));
const card = (name: string) => {
  const found = CARDS.find((item) => item.company_name === name);
  if (!found) throw new Error(`no card ${name}`);
  return found;
};

describe('readFilters', () => {
  it('has "needs me" on unless the address turns it off', () => {
    expect(filters()).toEqual({
      query: '', needsMe: true, overdue: false, market: null, kind: null, owner: null, step: null, status: null, next: null, gap: null,
    });
    expect(filters('needs=all&overdue=1&market=Japan&kind=fund&owner=u2&step=waiting&status=email_sent&next=wait&gap=no_date&q=ar')).toEqual({
      query: 'ar', needsMe: false, overdue: true, market: 'Japan', kind: 'fund', owner: 'u2', step: 'waiting',
      status: 'email_sent', next: 'wait', gap: 'no_date',
    });
    expect(filters('step=nonsense').step).toBeNull();
    expect(isFiltered(filters())).toBe(true);
    expect(isFiltered(filters('needs=all'))).toBe(false);
    expect(isFiltered(filters('needs=all&kind=fund'))).toBe(true);
    expect(filters('kind=bank').kind).toBeNull();
  });
});

describe('applyFilters', () => {
  it('"needs me" keeps the cards whose next action is mine: my own and the ones nobody owns', () => {
    expect(names(applyFilters(CARDS, filters(), 'u1', TODAY))).toEqual(['Arava', 'Negev']);
    expect(names(applyFilters(CARDS, filters(), 'u2', TODAY))).toEqual(['Sharon']);
    expect(needsPerson({ ...card('Sharon'), owner_id: null }, 'u1')).toBe(true);
  });

  it('filters by overdue, market, owner, step and text (company or contact)', () => {
    expect(names(applyFilters(CARDS, filters('needs=all&overdue=1'), 'u1', TODAY))).toEqual(['Arava']);
    expect(names(applyFilters(CARDS, filters('needs=all&market=Japan'), 'u1', TODAY))).toEqual(['Sharon']);
    expect(names(applyFilters(CARDS, filters('needs=all&owner=u2'), 'u1', TODAY))).toEqual(['Sharon']);
    expect(names(applyFilters(CARDS, filters('needs=all&step=closed'), 'u1', TODAY))).toEqual(['Carmel']);
    expect(names(applyFilters(CARDS, filters('needs=all&q=NOA'), 'u1', TODAY))).toEqual(['Sharon']);
    expect(names(applyFilters(CARDS, filters('needs=all&q=gal'), 'u1', TODAY))).toEqual(['Galil']);
  });
});

describe('applyFilters by kind', () => {
  it('R-CO-26: shows funds only, or companies only', () => {
    const cards = [{ ...card('Arava'), company_kind: 'fund' as const }, card('Sharon')];
    expect(names(applyFilters(cards, filters('needs=all&kind=fund'), 'u1', TODAY))).toEqual(['Arava']);
    expect(names(applyFilters(cards, filters('needs=all&kind=company'), 'u1', TODAY))).toEqual(['Sharon']);
  });
});

describe('sortCards', () => {
  it('keeps the steps in the flow\'s order whatever the column', () => {
    expect(names(sortCards(CARDS, { key: 'due', direction: 'asc' }, 'en'))).toEqual(['Negev', 'Arava', 'Sharon', 'Galil', 'Carmel']);
    expect(names(sortCards(CARDS, { key: 'company', direction: 'desc' }, 'en'))).toEqual(['Negev', 'Arava', 'Sharon', 'Galil', 'Carmel']);
  });

  it('orders a step by date with undated cards last, or by name', () => {
    const base = card('Arava');
    const step = [
      { ...base, id: 11, company_name: 'B', next_date: null },
      { ...base, id: 12, company_name: 'C', next_date: '2026-12-20' },
      { ...base, id: 13, company_name: 'A', next_date: '2026-12-10T09:00:00.000Z' },
    ];
    expect(names(sortCards(step, { key: 'due', direction: 'asc' }, 'en'))).toEqual(['A', 'C', 'B']);
    expect(names(sortCards(step, { key: 'due', direction: 'desc' }, 'en'))).toEqual(['C', 'A', 'B']);
    expect(names(sortCards(step, { key: 'company', direction: 'desc' }, 'en'))).toEqual(['C', 'B', 'A']);
  });
});

describe('filterChoices', () => {
  it('lists the markets and owners that occur', () => {
    expect(filterChoices([...CARDS, { ...card('Arava'), owner_id: null, owner_name: null }], 'en')).toEqual({
      markets: ['India', 'Japan'],
      owners: [{ key: 'u1', name: 'Shir' }, { key: 'u2', name: 'Dana' }, { key: 'none', name: null }],
    });
  });
});

describe('flow text helpers', () => {
  it('tell the group, the lateness, the days at the step and where the next action is done', () => {
    expect(CARDS.map(flowGroupOf)).toEqual(['approved', 'review', 'waiting', 'won', 'message']);
    expect(flowGroupOf({ ...card('Carmel'), flow: { ...card('Carmel').flow, next: { kind: 'done', outcome: 'lost' } }, status: 'lost' })).toBe('lost');
    expect(CARDS.map((item) => isOverdueCard(item, TODAY))).toEqual([true, false, false, false, false]);
    expect(card('Galil').next_date).toBe('2026-12-13T09:00:00.000Z');
    expect(daysAtStep(card('Galil'), FLOW_NOW)).toBe(1);
    expect(CARDS.map(actionTarget)).toEqual(['/leads/1', '/review', '/leads/3', '/leads/4', '/outreach?view=approve&draft=32']);
  });

  it('write a day short: numeric in Hebrew, with the month name in English, with the year when it is another one', () => {
    expect(dayOf('2026-12-05')).toBe('2026-12-05');
    expect(dayOf('2026-12-05T23:30:00.000Z')).toBe('2026-12-05');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(shortDay('2026-12-05', 'he', '2026')).toBe('5.12');
    expect(shortDay('2026-12-05', 'en', '2026')).toBe('5 Dec');
    expect(shortDay('2027-01-20', 'he', '2026')).toBe('20.1.27');
    expect(shortDay('2027-01-20', 'en', '2026')).toBe('20 Jan 2027');
  });
});
