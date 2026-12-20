// A pane whose width the user sets: drag its edge, or focus the edge and use the arrow keys; a double-click or Enter
// goes back to the default. Each pane remembers its width per browser, in localStorage. Until the user drags, the pane
// keeps its own CSS width (which may change between breakpoints).

import { useCallback, useEffect, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { useI18n } from '@/shared/i18n/index.ts';

const PREFIX = 'ymt.pane.';
const STEP = 16;
const BIG_STEP = 64;

export interface PaneWidthOptions {
  /** Names the pane in storage: "review-queue". */
  key: string;
  min: number;
  max: number;
}

export interface PaneWidth {
  /** The width the user chose, or null for the pane's own CSS width. */
  width: number | null;
  setWidth: (width: number) => void;
  reset: () => void;
  min: number;
  max: number;
}

const clamp = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)));

function readWidth(key: string, min: number, max: number): number | null {
  try {
    // Reading window.localStorage itself throws where the browser refuses storage.
    const stored = Number(window.localStorage.getItem(PREFIX + key));
    return stored > 0 ? clamp(stored, min, max) : null;
  } catch {
    return null;
  }
}

function writeWidth(key: string, width: number | null) {
  try {
    if (width === null) window.localStorage.removeItem(PREFIX + key);
    else window.localStorage.setItem(PREFIX + key, String(width));
  } catch {
    // A browser that refuses storage still resizes; it only forgets.
  }
}

/** The remembered width of one pane. */
export function usePaneWidth({ key, min, max }: PaneWidthOptions): PaneWidth {
  const [width, setStored] = useState(() => readWidth(key, min, max));
  const setWidth = useCallback((next: number) => {
    const value = clamp(next, min, max);
    setStored(value);
    writeWidth(key, value);
  }, [key, min, max]);
  const reset = useCallback(() => {
    setStored(null);
    writeWidth(key, null);
  }, [key]);
  return { width, setWidth, reset, min, max };
}

interface ResizeHandleProps {
  pane: PaneWidth;
  /** The pane being resized: its edge is where the handle sits. */
  paneRef: RefObject<HTMLElement | null>;
  /** The pane's edge that moves: "end" for a list at the start, "start" for a panel at the end. */
  edge: 'start' | 'end';
  className?: string;
}

/** The draggable edge of a pane. Put it inside the pane, which must be positioned and must not scroll itself. */
export function ResizeHandle({ pane, paneRef, edge, className = '' }: ResizeHandleProps) {
  const { t } = useI18n();
  const [dragging, setDragging] = useState(false);
  // The width the pane has on screen, for the separator's value while the pane keeps its CSS width.
  const [measured, setMeasured] = useState(0);
  useEffect(() => {
    const element = paneRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => setMeasured(Math.round(element.getBoundingClientRect().width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [paneRef]);

  // Whether the handle is on the pane's physical right: the end edge in LTR, the start edge in RTL.
  const onRight = () => {
    const element = paneRef.current;
    const rtl = element ? getComputedStyle(element).direction === 'rtl' : document.documentElement.dir === 'rtl';
    return (edge === 'end') !== rtl;
  };
  const current = () => pane.width ?? clamp(paneRef.current?.getBoundingClientRect().width ?? 0, pane.min, pane.max);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !paneRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragging || !paneRef.current) return;
    const rect = paneRef.current.getBoundingClientRect();
    pane.setWidth(onRight() ? event.clientX - rect.left : rect.right - event.clientX);
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? BIG_STEP : STEP;
    // The arrow toward the outside of the pane widens it.
    const grow = onRight() ? 'ArrowRight' : 'ArrowLeft';
    const shrink = onRight() ? 'ArrowLeft' : 'ArrowRight';
    const actions: Record<string, () => void> = {
      [grow]: () => pane.setWidth(current() + step),
      [shrink]: () => pane.setWidth(current() - step),
      Home: () => pane.setWidth(pane.min),
      End: () => pane.setWidth(pane.max),
      Enter: pane.reset,
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  return (
    // A focusable separator is the WAI-ARIA window splitter: interactive, though the lint rule does not know it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('common.resize')}
      aria-valuemin={pane.min}
      aria-valuemax={pane.max}
      aria-valuenow={pane.width ?? clamp(measured, pane.min, pane.max)}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the splitter takes the arrow keys
      tabIndex={0}
      title={t('common.resize')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={pane.reset}
      onKeyDown={onKeyDown}
      data-dragging={dragging || undefined}
      className={`group absolute inset-y-0 z-10 w-2 cursor-col-resize touch-none select-none outline-none ${edge === 'end' ? '-end-1' : '-start-1'} ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 start-1/2 w-0.5 -translate-x-1/2 bg-primary opacity-0 transition-opacity transition-ui group-hover:opacity-100 group-focus-visible:opacity-100 group-data-[dragging]:opacity-100 rtl:translate-x-1/2"
      />
    </div>
  );
}

/** The inline style that hands a chosen width to the pane's CSS, as a custom property; empty until the user drags. */
export function paneWidthStyle(name: `--${string}`, width: number | null): Record<string, string> | undefined {
  return width === null ? undefined : { [name]: `${width}px` };
}
