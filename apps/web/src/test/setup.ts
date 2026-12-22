// Runs before every test file: DOM matchers, the browser features jsdom lacks, and a fake Supabase client so that
// no test can reach the network.

import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { installMatchMedia, resetMediaQueries } from './matchMedia.ts';
import { MemoryStorage } from './memoryStorage.ts';

vi.mock('@/shared/supabase/client.ts', async () => ({ supabase: (await import('./fakeSupabase.ts')).fakeSupabase }));

installMatchMedia();
Object.defineProperty(window, 'localStorage', { value: new MemoryStorage(), configurable: true });

// jsdom has <dialog> but not its modal methods.
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute('open');
  this.dispatchEvent(new Event('close'));
};

// jsdom has no layout, so nothing to scroll to.
Element.prototype.scrollIntoView = () => undefined;

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetMediaQueries();
  document.documentElement.removeAttribute('data-theme');
  vi.clearAllMocks();
});
