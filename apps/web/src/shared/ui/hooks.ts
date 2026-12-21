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

interface HotkeyOptions {
  /** The bindings of the frame around a screen: a key the screen binds itself is the screen's alone. */
  fallback?: boolean;
}

interface HotkeyScope {
  bindings: HotkeyBindings;
  fallback: boolean;
}

/** How long after "g" the second key still counts as part of the sequence. */
const SEQUENCE_MS = 1500;
/** Everything bound now. One listener reads it, so all scopes agree on whether a key ends a sequence or stands alone. */
const scopes = new Set<HotkeyScope>();
let pending: { key: string; at: number } | null = null;

function handlersFor(binding: string): (() => void)[] {
  const bound = [...scopes].filter((scope) => Object.hasOwn(scope.bindings, binding));
  const own = bound.filter((scope) => !scope.fallback);
  return (own.length > 0 ? own : bound).flatMap((scope) => scope.bindings[binding] ?? []);
}

function onHotkey(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
  const key = event.key.toLowerCase();
  // Holding Shift for "?" is a press of its own, not the second key.
  if (key === 'shift') return;
  const first = pending !== null && Date.now() - pending.at < SEQUENCE_MS ? pending.key : null;
  pending = null;
  // The second key of a sequence never counts as a key of its own: "g s" goes to a screen and does not also press "s".
  const handlers = handlersFor(first === null ? key : `${first} ${key}`);
  if (handlers.length > 0) {
    event.preventDefault();
    for (const handler of handlers) handler();
    return;
  }
  if ([...scopes].some((scope) => Object.keys(scope.bindings).some((binding) => binding.startsWith(`${key} `)))) pending = { key, at: Date.now() };
}

/**
 * Keyboard shortcuts. `bindings` maps a key ("/", "?") or a two-key sequence ("g i") to a handler.
 * Ignored while typing in a field. Modifier shortcuts (Ctrl/⌘+K) are handled by their owners.
 */
export function useHotkeys(bindings: HotkeyBindings, { fallback = false }: HotkeyOptions = {}): void {
  const scope = useRef<HotkeyScope>({ bindings, fallback });
  useEffect(() => {
    scope.current.bindings = bindings;
    scope.current.fallback = fallback;
  });

  useEffect(() => {
    const own = scope.current;
    if (scopes.size === 0) window.addEventListener('keydown', onHotkey);
    scopes.add(own);
    return () => {
      scopes.delete(own);
      if (scopes.size > 0) return;
      window.removeEventListener('keydown', onHotkey);
      pending = null;
    };
  }, []);
}
