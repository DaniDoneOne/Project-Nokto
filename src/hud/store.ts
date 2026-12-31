import { useSyncExternalStore } from "react";

/** A value that changes many times a second. Only the components that call `use` render again. */
export function createStore<T>(value: T) {
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
  const get = () => value;
  return { get, set: (next: T) => { if (Object.is(next, value)) return; value = next; listeners.forEach((listener) => listener()); }, use: () => useSyncExternalStore(subscribe, get) };
}
