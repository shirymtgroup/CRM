import { describe, expect, it } from 'vitest';
import { changeBrief, readBrief } from './companyBrief.ts';

describe('the brief of a company (R-CO-27)', () => {
  it('reads the known texts and answers and leaves out the rest', () => {
    expect(readBrief({ about: ' Pumps ', why: '', abroad: 'yes', home: 'maybe', worth: 5, other: 'x', home_url: 'javascript:alert(1)' })).toEqual({ about: 'Pumps', abroad: 'yes' });
    for (const value of [null, undefined, 'text', []]) expect(readBrief(value)).toEqual({});
  });

  it('changes parts of it and removes the emptied ones', () => {
    expect(changeBrief({ via_agent: true, abroad: 'yes', worth: '5M', worth_url: 'https://a.example' }, { worth: '7M', worth_url: null })).toEqual({ abroad: 'yes', worth: '7M' });
  });
});
