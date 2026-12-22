import { afterEach, describe, expect, it, vi } from 'vitest';
import { readStored, readStoredJson, writeStored } from './storage.ts';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('storage', () => {
  it('keeps text and removes it with null', () => {
    writeStored('ymt.test', 'yes');
    expect(readStored('ymt.test')).toBe('yes');
    writeStored('ymt.test', null);
    expect(readStored('ymt.test')).toBeNull();
  });

  it('keeps the two areas apart', () => {
    writeStored('ymt.test', 'tab', 'session');
    expect(readStored('ymt.test', 'session')).toBe('tab');
    expect(readStored('ymt.test')).toBeNull();
    writeStored('ymt.test', null, 'session');
    expect(readStored('ymt.test', 'session')).toBeNull();
  });

  it('reads JSON, and answers null for a missing or broken value', () => {
    writeStored('ymt.test', '{"a":1}');
    expect(readStoredJson('ymt.test')).toEqual({ a: 1 });
    writeStored('ymt.test', '{broken');
    expect(readStoredJson('ymt.test')).toBeNull();
    expect(readStoredJson('ymt.other')).toBeNull();
  });

  it('forgets instead of failing where the browser refuses storage', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('SecurityError'); });
    expect(readStored('ymt.test')).toBeNull();
    expect(readStoredJson('ymt.test')).toBeNull();
    expect(() => writeStored('ymt.test', 'yes')).not.toThrow();
  });
});
