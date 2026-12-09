// Small UI hooks shared by primitives and pages.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const APP_TITLE = 'YMT Group';

/** Follows a CSS media query. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

export function useReducedMotion(): boolean {
  return useMediaQuery(REDUCED_MOTION_QUERY);
}

/** Animate a number from 0 to `target` once (skipped when motion is reduced). */
export function useCountUp(target: number, durationMs = 360): number {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (reduced) return undefined;
    let frame = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const progress = Math.min(1, (now - start) / durationMs);
      setValue(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs, reduced]);
  return reduced ? target : value;
}

/** Sets the document title for the current page (announced by screen readers on navigation). */
export function usePageTitle(title: string | undefined): void {
  useEffect(() => {
    if (title) document.title = `${title} · ${APP_TITLE}`;
  }, [title]);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export type HotkeyBindings = Record<string, () => void>;

/**
 * Keyboard shortcuts. `bindings` maps a key ("/", "?") or a two-key sequence ("g i") to a handler.
 * Ignored while typing in a field. Modifier shortcuts (Ctrl/⌘+K) are handled by their owners.
 */
export function useHotkeys(bindings: HotkeyBindings): void {
  const pending = useRef<string | null>(null);
  const latest = useRef(bindings);
  useEffect(() => {
    latest.current = bindings;
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      const sequence = pending.current ? `${pending.current} ${key}` : key;
      const handler = latest.current[sequence];
      if (handler) {
        event.preventDefault();
        pending.current = null;
        handler();
        return;
      }
      const startsSequence = Object.keys(latest.current).some((binding) => binding.startsWith(`${key} `));
      pending.current = startsSequence ? key : null;
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
