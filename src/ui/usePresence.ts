import { useEffect, useRef, useState } from "react";

/** Keeps the last value for a moment after it is gone, so that it can dissolve. */
export function usePresence<T>(value: T | null, ms = 760): { shown: T | null; leaving: boolean } {
  const [held, setHeld] = useState(value);
  const last = useRef(value);
  if (value !== null) last.current = value;
  useEffect(() => {
    if (value !== null) { setHeld(value); return; }
    const timer = window.setTimeout(() => setHeld(null), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return value !== null ? { shown: value, leaving: false } : { shown: held === null ? null : last.current, leaving: true };
}
