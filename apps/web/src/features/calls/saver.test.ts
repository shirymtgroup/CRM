import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveCall } from './api.ts';
import { createSaver } from './saver.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const at = (slide: number) => ({ state: { slide } });

describe('createSaver', () => {
  it('R-CALL-05: says while something written is not saved yet, also after a failure', async () => {
    const save = vi.fn<SaveCall>().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce('saved').mockResolvedValue('conflict');
    const saver = createSaver(save, vi.fn());
    expect(saver.pending()).toBe(false);
    saver.push(at(1));
    expect(saver.pending()).toBe(true);
    await vi.advanceTimersByTimeAsync(1500);
    expect(saver.pending()).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(saver.pending()).toBe(false);
    saver.push(at(2));
    await vi.advanceTimersByTimeAsync(1500);
    expect(saver.pending()).toBe(false);
  });

  it('waits until the changes pause and saves only the last', async () => {
    const save = vi.fn<SaveCall>().mockResolvedValue('saved');
    const saver = createSaver(save, vi.fn());
    saver.push(at(1));
    saver.push(at(2));
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1500);
    expect(save.mock.calls).toEqual([[at(2)]]);
  });

  it('saves one at a time, and what came in meanwhile right after', async () => {
    let finish: (() => void) | undefined;
    const save = vi.fn<SaveCall>().mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve('saved'); })).mockResolvedValue('saved');
    const saver = createSaver(save, vi.fn());
    saver.push(at(1));
    const flushed = saver.flush();
    saver.push(at(2));
    await vi.advanceTimersByTimeAsync(1500);
    expect(save).toHaveBeenCalledTimes(1);
    finish?.();
    await flushed;
    expect(save.mock.calls).toEqual([[at(1)], [at(2)]]);
  });

  it('tries a failed save again and keeps the mark of the summary', async () => {
    const save = vi.fn<SaveCall>().mockRejectedValueOnce(new Error('network')).mockResolvedValue('saved');
    const onStatus = vi.fn();
    const saver = createSaver(save, onStatus);
    saver.push({ ...at(1), summarised_at: 'now' });
    await saver.flush();
    expect(onStatus).toHaveBeenLastCalledWith('failed');
    saver.push(at(2));
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenLastCalledWith({ ...at(2), summarised_at: 'now' });
    expect(onStatus).toHaveBeenLastCalledWith('saved');
  });

  it('R-CALL-05: writes nothing more after a conflict', async () => {
    const save = vi.fn<SaveCall>().mockResolvedValue('conflict');
    const onStatus = vi.fn();
    const saver = createSaver(save, onStatus);
    saver.push(at(1));
    await saver.flush();
    saver.push(at(2));
    await saver.flush();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith('conflict');
  });
});
