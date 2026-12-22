// What the app remembers in this browser (language, theme, pane widths, unsaved text). Reading window.localStorage itself
// throws where the browser refuses storage, and writing throws when it is full, so every use goes through here (enforced
// by lint): the app then works for the visit and only forgets.

/** local: kept until removed; session: until the tab closes. */
type Area = 'local' | 'session';
const storageOf = (area: Area): Storage => (area === 'local' ? window.localStorage : window.sessionStorage);

/** The stored text; null when nothing is stored or the browser refuses storage. */
export function readStored(key: string, area: Area = 'local'): string | null {
  try {
    return storageOf(area).getItem(key);
  } catch {
    return null;
  }
}

/** The stored JSON value, unchecked: the caller narrows it. Null when there is none or it is not JSON. */
export function readStoredJson(key: string): unknown {
  try {
    return JSON.parse(readStored(key) ?? 'null');
  } catch {
    return null;
  }
}

/** Stores the text, or with null removes the key. */
export function writeStored(key: string, value: string | null, area: Area = 'local'): void {
  try {
    if (value === null) storageOf(area).removeItem(key);
    else storageOf(area).setItem(key, value);
  } catch {
    // Not remembered; nothing else depends on it.
  }
}
