import { describe, expect, it, vi } from 'vitest';
import { PAGE_ROWS, readAll } from './readAll.ts';

describe('readAll', () => {
  it('asks for the next page until one is not full', async () => {
    const table = Array.from({ length: PAGE_ROWS + 5 }, (_none, index) => index);
    const page = vi.fn((from: number, to: number) => Promise.resolve({ data: table.slice(from, to + 1), error: null }));
    expect(await readAll(page)).toEqual(table);
    expect(page.mock.calls).toEqual([[0, PAGE_ROWS - 1], [PAGE_ROWS, 2 * PAGE_ROWS - 1]]);
  });

  it('stops at the first refusal, with its reason', async () => {
    await expect(readAll(() => Promise.resolve({ data: null, error: { message: 'permission denied' } }))).rejects.toThrow('permission denied');
  });
});
