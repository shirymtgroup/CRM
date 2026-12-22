import { describe, expect, it } from 'vitest';
import { containsPattern, startsWithPattern } from './ilike.ts';

describe('containsPattern', () => {
  it('wraps the text in wildcards and quotes, so commas and brackets are harmless', () => {
    expect(containsPattern('  Teva, Ltd (IL) ')).toBe('"*Teva, Ltd (IL)*"');
  });

  it('replaces the characters that would break or widen the filter', () => {
    expect(containsPattern('a"b\\c%d*e')).toBe('"*a_b_c_d_e*"');
  });
});

describe('startsWithPattern', () => {
  it('matches names that begin with the text, taken literally', () => {
    expect(startsWithPattern(' 100% Tahini ')).toBe('100_ Tahini%');
  });
});
