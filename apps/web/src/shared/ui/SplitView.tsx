// Master–detail for the queues (Review, Outreach): a list of items beside the selected one, each scrolling on its
// own, with the decision bar pinned under the detail. On a phone the list is the page and the detail replaces it.
// On wider screens the user can drag the list's inner edge to change its width; each queue remembers its own.

import { createContext, useContext, useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { ResizeHandle, paneWidthStyle, usePaneWidth } from './Resizer.tsx';

interface SplitViewProps {
  master: ReactNode;
  detail: ReactNode;
  /** On a phone: show the detail instead of the list. Wider screens always show both. */
  detailOpen: boolean;
  /** On a phone: a back link above the detail. */
  onBack?: () => void;
  backLabel?: string;
  /** `rail`: a narrow list of names at the end side, so the open item takes the screen. */
  layout?: 'list' | 'rail';
  /** Names the list's width in storage, so each queue keeps its own: "review". */
  resizeKey?: string;
  className?: string;
}

export function SplitView({ master, detail, detailOpen, onBack, backLabel, layout = 'list', resizeKey = 'queue', className = '' }: SplitViewProps) {
  const rail = layout === 'rail';
  const pane = usePaneWidth({ key: `split.${resizeKey}`, min: rail ? 160 : 240, max: 720 });
  const masterRef = useRef<HTMLDivElement>(null);
  const columns = rail
    ? 'md:grid-cols-[minmax(0,1fr)_min(var(--master-w,200px),60%)] wide:grid-cols-[minmax(0,1fr)_min(var(--master-w,232px),60%)]'
    : 'md:grid-cols-[min(var(--master-w,320px),60%)_minmax(0,1fr)] wide:grid-cols-[min(var(--master-w,380px),60%)_minmax(0,1fr)]';
  return (
    <div style={paneWidthStyle('--master-w', pane.width)} className={`md:grid md:h-full md:min-h-0 ${columns} ${className}`}>
      <div
        ref={masterRef}
        data-pane="master"
        className={`relative min-h-0 border-line md:flex md:flex-col ${rail ? 'md:order-2 md:border-s md:bg-sunken/40' : 'md:border-e'} ${detailOpen ? 'max-md:hidden' : ''}`}
      >
        <div className="relative min-h-0 md:flex-1 md:overflow-auto">{master}</div>
        {/* The list's inner edge: its end beside the detail, or its start as a rail at the end side. */}
        <ResizeHandle pane={pane} paneRef={masterRef} edge={rail ? 'start' : 'end'} className="max-md:hidden" />
      </div>
      <div data-pane="detail" className={`relative min-h-0 flex-col md:flex md:overflow-auto ${detailOpen ? 'flex' : 'max-md:hidden'}`}>
        {onBack && backLabel && (
          <button type="button" onClick={onBack} className="mx-3 mt-2 inline-flex h-10 items-center gap-1 self-start text-sm font-medium text-link md:hidden">
            <ChevronLeft aria-hidden="true" size={16} className="rtl:-scale-x-100" />{backLabel}
          </button>
        )}
        {detail}
      </div>
    </div>
  );
}

interface QueueContextValue {
  baseId: string;
  selectedKey: string | null | undefined;
  onSelect: (key: string) => void;
}

const QueueContext = createContext<QueueContextValue | null>(null);

interface QueueListProps {
  /** Accessible name: "Lead cards to review". */
  label: string;
  selectedKey: string | null | undefined;
  onSelect: (key: string) => void;
  children: ReactNode;
  className?: string;
}

/** The master list: a listbox. Arrow keys and J / K move the selection; Home / End jump to the ends. */
export function QueueList({ label, selectedKey, onSelect, children, className = '' }: QueueListProps) {
  const baseId = useId();
  const list = useRef<HTMLDivElement>(null);

  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const options = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    if (options.length === 0) return;
    const index = options.findIndex((option) => option.dataset.key === selectedKey);
    const key = event.key.toLowerCase();
    const moves: Record<string, number> = {
      arrowdown: Math.min(index + 1, options.length - 1), j: Math.min(index + 1, options.length - 1),
      arrowup: Math.max(index - 1, 0), k: Math.max(index - 1, 0), home: 0, end: options.length - 1,
    };
    const next = moves[key];
    if (next === undefined) return;
    event.preventDefault();
    const nextKey = options[next]?.dataset.key;
    if (nextKey !== undefined && nextKey !== selectedKey) onSelect(nextKey);
  }

  return (
    <QueueContext.Provider value={{ baseId, selectedKey, onSelect }}>
      <div
        ref={list}
        role="listbox"
        aria-label={label}
        aria-activedescendant={selectedKey ? `${baseId}-${selectedKey}` : undefined}
        tabIndex={0}
        onKeyDown={onKeyDown}
        className={`focus-visible:outline-offset-[-2px] ${className}`}
      >
        {children}
      </div>
    </QueueContext.Provider>
  );
}

interface QueueItemProps {
  /** Unique in its list; handed to the list's `onSelect`. */
  itemKey: string;
  title: ReactNode;
  /** Up to two lines under the title. */
  summary?: ReactNode;
  /** Badges and small facts on the last line. */
  meta?: ReactNode;
  /** At the end of the title line: tier, score or time. */
  end?: ReactNode;
  /** Not looked at yet: a bold title. */
  unread?: boolean;
  /** One short line: the title and its `end`, for a narrow list. */
  dense?: boolean;
}

export function QueueItem({ itemKey, title, summary, meta, end, unread = false, dense = false }: QueueItemProps) {
  const queue = useContext(QueueContext);
  if (!queue) throw new Error('QueueItem must be used inside QueueList');
  const selected = queue.selectedKey === itemKey;
  const element = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // jsdom has no scrollIntoView.
    if (selected && typeof element.current?.scrollIntoView === 'function') element.current.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the keyboard drives the list from the listbox (aria-activedescendant)
    <div
      ref={element}
      id={`${queue.baseId}-${itemKey}`}
      role="option"
      aria-selected={selected}
      tabIndex={-1}
      data-key={itemKey}
      onClick={() => queue.onSelect(itemKey)}
      className={`relative cursor-pointer border-line transition-colors transition-ui ${dense ? 'px-3 py-2' : 'border-b px-4 py-3'} ${selected ? 'bg-selected' : 'hover:bg-sunken'}`}
    >
      {selected && <span aria-hidden="true" className="absolute inset-y-0 start-0 w-0.5 bg-primary" />}
      <div className="flex items-center gap-2">
        <span dir={dense ? 'auto' : undefined} className={`min-w-0 flex-1 truncate text-fg ${dense ? 'align-parent ' : ''}${dense ? 'text-sm' : 'text-base'} ${unread ? 'font-bold' : dense ? 'font-medium' : 'font-semibold'}`}>{title}</span>
        {end && <span className="flex shrink-0 items-center gap-1.5 text-xs text-subtle">{end}</span>}
      </div>
      {summary && <p dir="auto" className="align-parent mt-[3px] line-clamp-2 text-sm text-muted">{summary}</p>}
      {meta && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-subtle">{meta}</div>}
    </div>
  );
}

interface DecisionBarProps {
  /** Accessible name: "Decide on this lead card". */
  label: string;
  /** The decisions: the primary one first. */
  children: ReactNode;
  /** Keyboard hint at the end; shown on wide screens only. */
  hint?: ReactNode;
  className?: string;
}

/** Pinned under a detail pane. On a phone it sits above the tab bar and the buttons share the width. */
export function DecisionBar({ label, children, hint, className = '' }: DecisionBarProps) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className={`no-print sticky bottom-0 z-[3] mt-auto flex items-center gap-2 border-t border-line bg-surface/90 px-6 py-3 backdrop-blur-md max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(58px+env(safe-area-inset-bottom))] max-md:px-3 max-md:py-2.5 max-md:[&>:not([data-hint])]:flex-1 max-md:[&_button]:w-full max-md:[&_button]:px-1.5 ${className}`}
    >
      {children}
      {hint && <div data-hint className="ms-auto hidden items-center gap-1.5 text-xs text-subtle wide:flex">{hint}</div>}
    </div>
  );
}
