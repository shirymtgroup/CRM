// Saves a preparation while the call goes on: a moment after the last change, one save at a time, and again when one
// failed. After a conflict it stops, so nobody's answers are written over.

import type { CallChanges, SaveCall } from './api.ts';

export type SaveStatus = 'saved' | 'saving' | 'failed' | 'conflict';

export interface Saver {
  /** Keeps the change; it is written when the changes pause. */
  push: (changes: CallChanges) => void;
  /** Writes what waits now. */
  flush: () => Promise<void>;
  /** Whether something written is not in the CRM yet and still may get there. */
  pending: () => boolean;
}

export function createSaver(save: SaveCall, onStatus: (status: SaveStatus) => void, { delayMs = 1500, retryMs = 5000 } = {}): Saver {
  let waiting: CallChanges | null = null;
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  function later(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(() => { void flush(); }, ms);
  }

  async function work() {
    while (waiting !== null && !stopped) {
      const next: CallChanges = waiting;
      waiting = null;
      onStatus('saving');
      try {
        if (await save(next) === 'conflict') {
          stopped = true;
          onStatus('conflict');
          return;
        }
      } catch {
        // What came in meanwhile is newer; a summary's mark is kept either way.
        waiting = { ...next, ...(waiting as CallChanges | null) };
        onStatus('failed');
        later(retryMs);
        return;
      }
      if (waiting === null) onStatus('saved');
    }
  }

  function flush(): Promise<void> {
    clearTimeout(timer);
    running ??= work().finally(() => { running = null; });
    return running;
  }

  return {
    push(changes) {
      if (stopped) return;
      waiting = { ...waiting, ...changes };
      later(delayMs);
    },
    flush,
    pending: () => !stopped && (waiting !== null || running !== null),
  };
}
