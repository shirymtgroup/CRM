import { describe, expect, it } from 'vitest';
import type { CompanyListRow } from '../types.ts';
import {
  distribution, filterRows, groupRows, isClosedStatus, isNextStepOverdue, lastTouch, mandateLabel, pickNextStep, sortRows, type BoardFilters, type BoardPeople,
} from './model.ts';

const PEOPLE: BoardPeople = { order: ['omer', 'shir'], name: (id) => ({ omer: 'Omer Levi', shir: 'Shir Cohen' })[id] ?? '—' };

function company(id: number, name: string, extra: Partial<CompanyListRow> = {}): CompanyListRow {
  return {
    id, name, industry: 'Water', country: 'Israel', website: null, employees_min: null, employees_max: null, revenue_usd_min: null, revenue_usd_max: null,
    kind: 'company', is_client: false, origin: 'manual', updated_at: '2026-12-01T00:00:00Z', description: null, notes: null, original_disqualification: null,
    search_template_codes: [], outreach_owner_id: null, reapproach: null, verified_contacts: 0, in_flow: false, main_contact: null, contacts: [], open_leads: 0,
    open_lead_value: 0, last_activity_at: '2026-12-01T00:00:00Z', markets: {}, current_lead: null, board_status: 'no_lead', owner_id: null, next_step: null,
    touches: 0, last_touch_at: null, ...extra,
  };
}
const task = (id: number, due: string | null, description = `Task ${id}`) => ({ id, description, due_date: due, assignee_id: 'shir' });
const names = (rows: readonly CompanyListRow[]) => rows.map((row) => row.name);
const ALL: BoardFilters = { search: '', owner: { kind: 'all' }, kind: null, hideClosed: false };

describe('pickNextStep', () => {
  it('is null without tasks', () => {
    expect(pickNextStep([])).toBeNull();
  });

  it('takes the earliest due date, undated tasks last, equal dates by id', () => {
    expect(pickNextStep([task(1, null), task(2, '2026-12-20'), task(3, '2026-12-10'), task(4, '2026-12-10')])?.id).toBe(3);
    expect(pickNextStep([task(9, '2026-12-10'), task(4, '2026-12-10')])?.id).toBe(4);
    expect(pickNextStep([task(5, null), task(2, null)])?.id).toBe(2);
    expect(pickNextStep([task(5, null), task(6, '2030-01-01')])?.id).toBe(6);
  });
});

describe('lastTouch', () => {
  it('counts the outbound activities and gives the latest', () => {
    expect(lastTouch([])).toEqual({ count: 0, at: null });
    expect(lastTouch([{ occurred_at: '2026-12-02T08:00:00Z' }, { occurred_at: '2026-12-09T08:00:00Z' }, { occurred_at: '2026-11-01T08:00:00Z' }]))
      .toEqual({ count: 3, at: '2026-12-09T08:00:00Z' });
  });
});

describe('mandateLabel', () => {
  it('joins the codes, sorted and each once; empty without codes', () => {
    expect(mandateLabel([])).toBe('');
    expect(mandateLabel(['SH3', 'SH1'])).toBe('SH1 + SH3');
    expect(mandateLabel(['SH1', ' SH1 ', ''])).toBe('SH1');
  });
});

describe('isNextStepOverdue', () => {
  const due = (date: string | null, extra: Partial<CompanyListRow> = {}) => company(1, 'A', { next_step: task(1, date), board_status: 'linkedin_sent', ...extra });
  it('is overdue only before today and only while the company is not closed', () => {
    expect(isNextStepOverdue(due('2026-12-19'), '2026-12-20')).toBe(true);
    expect(isNextStepOverdue(due('2026-12-20'), '2026-12-20')).toBe(false);
    expect(isNextStepOverdue(due(null), '2026-12-20')).toBe(false);
    expect(isNextStepOverdue(company(1, 'A'), '2026-12-20')).toBe(false);
    expect(isNextStepOverdue(due('2026-12-01', { board_status: 'not_interested' }), '2026-12-20')).toBe(false);
    expect(isNextStepOverdue(due('2026-12-01', { board_status: 'rejected' }), '2026-12-20')).toBe(false);
    expect(isNextStepOverdue(due('2026-12-01', { board_status: 'won' }), '2026-12-20')).toBe(true);
  });
});

describe('isClosedStatus', () => {
  it('is lost (any reason) or rejected', () => {
    expect(['not_interested', 'no_answer', 'not_relevant', 'closed_other', 'rejected'].every((status) => isClosedStatus(status as never))).toBe(true);
    expect(isClosedStatus('won')).toBe(false);
    expect(isClosedStatus('deferred')).toBe(false);
  });
});

describe('filterRows', () => {
  const rows = [
    company(1, 'AquaPure', { main_contact: { id: 1, full_name: 'Noa Levi', job_title: null, email: null, phone: null, linkedin_url: null }, owner_id: 'shir' }),
    company(2, 'Galil Foods', { industry: 'Food', owner_id: 'omer', next_step: task(1, null, 'Send the DECK') }),
    company(3, 'Negev', { board_status: 'no_answer' }),
  ];

  it('searches the name, the contact, the segment and the next step, whatever the letter case', () => {
    expect(names(filterRows(rows, { ...ALL, search: ' noa ' }))).toEqual(['AquaPure']);
    expect(names(filterRows(rows, { ...ALL, search: 'food' }))).toEqual(['Galil Foods']);
    expect(names(filterRows(rows, { ...ALL, search: 'deck' }))).toEqual(['Galil Foods']);
    expect(names(filterRows(rows, { ...ALL, search: 'neg' }))).toEqual(['Negev']);
    expect(filterRows(rows, { ...ALL, search: '' })).toHaveLength(3);
  });

  it('R-CO-26: filters by kind: funds only, or companies only', () => {
    const mixed = [...rows, company(99, 'Gilboa Ventures', { kind: 'fund' })];
    expect(names(filterRows(mixed, { ...ALL, kind: 'fund' }))).toEqual(['Gilboa Ventures']);
    expect(filterRows(mixed, { ...ALL, kind: 'company' })).toHaveLength(rows.length);
  });

  it('filters by owner: one person, or nobody', () => {
    expect(names(filterRows(rows, { ...ALL, owner: { kind: 'person', id: 'omer' } }))).toEqual(['Galil Foods']);
    expect(names(filterRows(rows, { ...ALL, owner: { kind: 'none' } }))).toEqual(['Negev']);
  });

  it('hides closed companies', () => {
    expect(names(filterRows(rows, { ...ALL, hideClosed: true }))).toEqual(['AquaPure', 'Galil Foods']);
  });
});

describe('sortRows', () => {
  const rows = [
    company(1, 'Bet', { last_touch_at: '2026-12-05T00:00:00Z', owner_id: 'shir', board_status: 'proposal', reapproach: 'do_not_approach' }),
    company(2, 'Alef', { last_touch_at: null, owner_id: null, board_status: 'not_started', next_step: task(1, '2026-12-09', 'zeta') }),
    company(3, 'Gimel', { last_touch_at: '2026-12-01T00:00:00Z', owner_id: 'omer', board_status: 'no_lead', reapproach: 'approach', search_template_codes: ['SH3'] }),
    company(4, 'Dalet', { last_touch_at: '2026-12-01T00:00:00Z', industry: '', next_step: task(2, null, 'alpha'), search_template_codes: ['SH1'] }),
  ];
  const by = (key: Parameters<typeof sortRows>[1]['key'], direction: 'asc' | 'desc' = 'asc') => names(sortRows(rows, { key, direction }, PEOPLE, 'en'));

  it('sorts by name both ways', () => {
    expect(by('name')).toEqual(['Alef', 'Bet', 'Dalet', 'Gimel']);
    expect(by('name', 'desc')).toEqual(['Gimel', 'Dalet', 'Bet', 'Alef']);
  });

  it('keeps empty cells last in both directions; ties by name', () => {
    expect(by('last_touch')).toEqual(['Dalet', 'Gimel', 'Bet', 'Alef']);
    expect(by('last_touch', 'desc')).toEqual(['Bet', 'Dalet', 'Gimel', 'Alef']);
    expect(by('next_date')).toEqual(['Alef', 'Bet', 'Dalet', 'Gimel']);
    expect(by('next_date', 'desc')).toEqual(['Alef', 'Bet', 'Dalet', 'Gimel']);
    expect(by('segment', 'desc')).toEqual(['Alef', 'Bet', 'Gimel', 'Dalet']);
  });

  it('sorts statuses and approach-again in their own order, owners by name, mandates by label', () => {
    expect(by('status')).toEqual(['Alef', 'Bet', 'Dalet', 'Gimel']); // Dalet and Gimel have no lead: by name
    expect(by('reapproach')).toEqual(['Gimel', 'Bet', 'Alef', 'Dalet']);
    expect(by('owner')).toEqual(['Gimel', 'Bet', 'Alef', 'Dalet']);
    expect(by('owner', 'desc')).toEqual(['Bet', 'Gimel', 'Alef', 'Dalet']);
    expect(by('mandate')).toEqual(['Dalet', 'Gimel', 'Alef', 'Bet']);
    expect(by('next_step')).toEqual(['Dalet', 'Alef', 'Bet', 'Gimel']);
    expect(by('contact')).toEqual(['Alef', 'Bet', 'Dalet', 'Gimel']);
  });
});

describe('groupRows', () => {
  const rows = [
    company(1, 'A', { board_status: 'proposal', owner_id: 'shir', search_template_codes: ['SH3', 'SH1'], reapproach: 'check_first', industry: 'Water' }),
    company(2, 'B', { board_status: 'linkedin_sent', owner_id: null, industry: ' Food ' }),
    company(3, 'C', { board_status: 'no_lead', owner_id: 'omer', search_template_codes: ['SH1'], reapproach: 'approach', industry: '' }),
    company(4, 'D', { board_status: 'linkedin_sent', owner_id: 'ghost', search_template_codes: ['SH1', 'SH3'], industry: 'Food' }),
  ];
  const groups = (by: Parameters<typeof groupRows>[1]) => groupRows(rows, by, PEOPLE, 'en').map((group) => [group.key, names(group.rows)]);

  it('groups by status in the order of the work, leaving empty groups out', () => {
    expect(groups('status')).toEqual([['linkedin_sent', ['B', 'D']], ['proposal', ['A']], ['no_lead', ['C']]]);
  });

  it('groups by owner by name, an unknown person after the known ones, nobody last', () => {
    expect(groups('owner')).toEqual([['omer', ['C']], ['shir', ['A']], ['ghost', ['D']], ['', ['B']]]);
  });

  it('groups by the joined mandate codes, without codes last', () => {
    expect(groups('mandate')).toEqual([['SH1', ['C']], ['SH1 + SH3', ['A', 'D']], ['', ['B']]]);
  });

  it('groups by approach-again in its order and by segment alphabetically, empties last', () => {
    expect(groups('reapproach')).toEqual([['approach', ['C']], ['check_first', ['A']], ['', ['B', 'D']]]);
    expect(groups('segment')).toEqual([['Food', ['B', 'D']], ['Water', ['A']], ['', ['C']]]);
  });
});

describe('distribution', () => {
  it('counts each value in the order given, then values outside the order, without zeros', () => {
    const rows = [company(1, 'A', { reapproach: 'approach' }), company(2, 'B'), company(3, 'C', { reapproach: 'approach' })];
    expect(distribution(rows, (row) => row.reapproach ?? '', ['check_first', 'approach'])).toEqual([['approach', 2], ['', 1]]);
  });
});
