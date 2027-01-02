import { useState } from "react";

const memory = new Map<string, unknown>();

/** Like `useState`, but the choice is still there after opening a note from the
 * page and coming back. Kept until the app closes; nothing is written to disk. */
export function usePageMemory<T>(key: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => (memory.has(key) ? (memory.get(key) as T) : initial));
  return [value, (next) => { memory.set(key, next); setValue(next); }];
}
