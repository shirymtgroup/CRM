import { describe, expect, it } from 'vitest';
import type { FoundRecord } from './api.ts';
import { RECENT_LIMIT, readRecent, recentKey, rememberRecord } from './recent.ts';

const company = (id: number): FoundRecord => ({ kind: 'company', id, title: `Company ${id}`, detail: null, to: `/companies/${id}` });

describe('recent records', () => {
  it('keeps the latest first, each record once, and only so many', () => {
    for (let id = 1; id <= RECENT_LIMIT + 2; id += 1) rememberRecord('u1', company(id));
    rememberRecord('u1', { ...company(5), title: 'Renamed' });
    expect(readRecent('u1').map((record) => record.title)).toEqual(['Renamed', 'Company 8', 'Company 7', 'Company 6', 'Company 4', 'Company 3']);
  });

  it('is kept per person', () => {
    rememberRecord('u1', company(1));
    expect(readRecent('u2')).toEqual([]);
  });

  it('ignores anything else found in the storage', () => {
    window.localStorage.setItem(recentKey('u1'), 'not json');
    expect(readRecent('u1')).toEqual([]);
    window.localStorage.setItem(recentKey('u1'), JSON.stringify([{ ...company(1), to: 'https://elsewhere.example' }, null, company(2)]));
    expect(readRecent('u1')).toEqual([company(2)]);
  });
});
