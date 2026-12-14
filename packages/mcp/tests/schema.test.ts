import { describe, expect, it } from 'vitest';
import { InputError, PAGING, day, flag, id, integer, listOf, object, oneOf, text, url, validate } from '../src/schema.ts';

const schema = object({
  name: text('n', { maxLength: 5 }), kind: oneOf(['a', 'b'], 'k'), n: integer('n', { minimum: 1, maximum: 3 }), yes: flag('y'),
  when: day('d'), link: url('u'), tags: listOf(text('t'), 'tags', { minItems: 1, maxItems: 2 }), ref: id('r'), ...PAGING,
}, ['name']);

const fails = (value: unknown) => {
  try {
    validate(schema, value);
  } catch (error) {
    expect(error).toBeInstanceOf(InputError);
    return (error as Error).message;
  }
  throw new Error('did not fail');
};

describe('validate', () => {
  it('trims text, drops nulls, fills defaults', () => {
    expect(validate(schema, { name: ' ab ', kind: null, when: '2026-01-31' })).toEqual({ name: 'ab', when: '2026-01-31', limit: 20, offset: 0 });
  });
  it('names the field that is wrong', () => {
    expect(fails({})).toBe('arguments.name is required');
    expect(fails({ name: 'abcdef' })).toBe('arguments.name is longer than 5 characters');
    expect(fails({ name: '  ' })).toBe('arguments.name is empty');
    expect(fails({ name: 'a', kind: 'c' })).toBe('arguments.kind must be one of: a, b');
    expect(fails({ name: 'a', n: 1.5 })).toBe('arguments.n must be a whole number');
    expect(fails({ name: 'a', n: 4 })).toBe('arguments.n must be at most 3');
    expect(fails({ name: 'a', ref: 0 })).toBe('arguments.ref must be at least 1');
    expect(fails({ name: 'a', yes: 'true' })).toBe('arguments.yes must be true or false');
    expect(fails({ name: 'a', when: '31.1.2026' })).toBe('arguments.when must be a date YYYY-MM-DD');
    expect(fails({ name: 'a', when: '2026-13-45' })).toBe('arguments.when must be a date YYYY-MM-DD');
    expect(fails({ name: 'a', link: 'ftp://x' })).toBe('arguments.link must be an http(s) address');
    expect(fails({ name: 'a', tags: [] })).toBe('arguments.tags needs at least 1 item(s)');
    expect(fails({ name: 'a', tags: ['x', 'y', 'z'] })).toBe('arguments.tags can have at most 2 items');
    expect(fails({ name: 'a', tags: 'x' })).toBe('arguments.tags must be a list');
    expect(fails({ name: 'a', tags: [3] })).toBe('arguments.tags[0] must be text');
    expect(fails({ name: 'a', other: 1 })).toBe('arguments has an unknown field: other');
    expect(fails([])).toBe('arguments must be an object');
  });
  it('checks a pattern without a known format', () => {
    expect(() => validate(text('x', { pattern: '^A' }), 'B')).toThrow('arguments is not in the expected form');
    expect(validate({ description: 'anything' }, 5)).toBe(5);
    expect(validate({ type: 'number', description: 'n' }, 1.5)).toBe(1.5);
    expect(() => validate({ type: 'number', description: 'n' }, Number.NaN)).toThrow('must be a number');
  });
});
