import { useEffect, useState } from 'react';

/** The value once it stopped changing for `delayMs`: a search box asks the database when typing pauses, not per key. */
export function useDebounced<Value>(value: Value, delayMs = 160): Value {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}
