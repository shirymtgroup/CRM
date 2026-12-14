import { describe, expect, it } from 'vitest';
import {
  EMPTY_CRITERIA, changeNoteProblem, codeProblem, criteriaOf, criteriaProblems, fromDraft, rangeProblem, sameCriteria, sectionsWithProblems, toDraft,
  wholeNumber, type Criteria,
} from './criteria.ts';

const GOOD: Criteria = {
  ...EMPTY_CRITERIA,
  target_countries: ['Japan'],
  need_types: ['market_entry_distribution'],
  accept_rule: 'A public distributor search.',
  proposed_service: 'Market entry in Japan',
  employees_min: 50,
  employees_max: 500,
};

describe('criteria', () => {
  it('reads a version row and leaves out values that are not known', () => {
    const criteria = criteriaOf({
      ...GOOD, target_countries: ['Japan', 3], need_types: ['market_entry_distribution', 'astrology'], sectors: ['agri_food', 'space'],
      extra_needs: null, false_positives: [], extra_sectors: [], search_terms: ['water'], exclusions: [], service_codes: ['IL-01'],
    });
    expect(criteria.target_countries).toEqual(['Japan']);
    expect(criteria.need_types).toEqual(['market_entry_distribution']);
    expect(criteria.sectors).toEqual(['agri_food']);
    expect(criteria.extra_needs).toEqual([]);
    expect(criteria.search_terms).toEqual(['water']);
  });

  it('goes to a draft and back unchanged, trimming lines and dropping empty ones', () => {
    const draft = toDraft(GOOD);
    expect(draft.employees_min).toBe('50');
    expect(fromDraft(draft)).toEqual(GOOD);
    expect(fromDraft({ ...draft, target_countries: ' Japan \n\n India ', extra_needs: 'a\na', revenue_min_usd: '1,000,000' })).toMatchObject({
      target_countries: ['Japan', 'India'], extra_needs: ['a'], revenue_min_usd: 1000000,
    });
    expect(sameCriteria(draft, toDraft(GOOD))).toBe(true);
  });

  it('reads whole numbers as people type them', () => {
    expect(wholeNumber('')).toBeNull();
    expect(wholeNumber(' 1,200 ')).toBe(1200);
    expect(wholeNumber('$5000')).toBe(5000);
    expect(wholeNumber('2M')).toBeUndefined();
    expect(wholeNumber('-3')).toBeUndefined();
  });

  it('finds nothing wrong in good criteria', () => {
    expect(criteriaProblems(toDraft(GOOD))).toEqual({});
  });

  it('mirrors what the database refuses', () => {
    const problems = criteriaProblems({
      ...toDraft(EMPTY_CRITERIA), employees_min: '500', employees_max: '50', revenue_floor_usd: 'lots',
      search_terms: `ok\n${'x'.repeat(301)}`, false_positives: Array.from({ length: 51 }, (_, index) => `case ${index}`).join('\n'),
    });
    expect(problems.target_countries).toEqual({ problem: 'required' });
    expect(problems.need_types).toEqual({ problem: 'needOne' });
    expect(problems.accept_rule).toEqual({ problem: 'required' });
    expect(problems.proposed_service).toEqual({ problem: 'required' });
    expect(problems.employees_min).toEqual({ problem: 'minAboveMax' });
    expect(problems.revenue_floor_usd).toEqual({ problem: 'notNumber' });
    expect(problems.search_terms).toEqual({ problem: 'lineTooLong', line: 2, count: 301, max: 300 });
    expect(problems.false_positives).toEqual({ problem: 'tooManyLines', count: 51, max: 50 });
    expect(sectionsWithProblems(problems)).toEqual(['what', 'company', 'search', 'offer']);
  });

  it('takes a written need instead of a chosen one', () => {
    expect(criteriaProblems({ ...toDraft(GOOD), need_types: [], extra_needs: 'A partner for cold storage' }).need_types).toBeUndefined();
  });

  it('checks the code, the change note and the settings ranges', () => {
    expect(codeProblem('')).toEqual({ problem: 'required' });
    expect(codeProblem('jp-1')).toEqual({ problem: 'code' });
    expect(codeProblem('JP1')).toBeUndefined();
    expect(changeNoteProblem(' ')).toEqual({ problem: 'required' });
    expect(changeNoteProblem('x'.repeat(3001))).toEqual({ problem: 'tooLong', count: 3001, max: 3000 });
    expect(rangeProblem('9', 10, 20)).toEqual({ problem: 'range', min: 10, max: 20 });
    expect(rangeProblem('15', 10, 20)).toBeUndefined();
    expect(rangeProblem('', 10, 20)).toEqual({ problem: 'required' });
  });
});
