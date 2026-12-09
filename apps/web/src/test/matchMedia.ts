// A window.matchMedia for jsdom whose answers a test can set and change.

const matching = new Map<string, boolean>();
const listeners = new Map<string, Set<() => void>>();

function listenersOf(query: string): Set<() => void> {
  const existing = listeners.get(query);
  if (existing) return existing;
  const created = new Set<() => void>();
  listeners.set(query, created);
  return created;
}

export function installMatchMedia(): void {
  window.matchMedia = (query: string): MediaQueryList => ({
    get matches() {
      return matching.get(query) ?? false;
    },
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject | null) => {
      if (typeof listener === 'function') listenersOf(query).add(listener as () => void);
    },
    removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject | null) => {
      if (typeof listener === 'function') listenersOf(query).delete(listener as () => void);
    },
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => true,
  });
}

/** Makes a media query match (or not) and tells the components that follow it. */
export function setMediaQuery(query: string, matches: boolean): void {
  matching.set(query, matches);
  listenersOf(query).forEach((listener) => listener());
}

export function resetMediaQueries(): void {
  matching.clear();
  listeners.clear();
}
