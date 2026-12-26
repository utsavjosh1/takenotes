import { useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { moveRovingIndex } from "@takenotes/ui";

/** A list that takes one Tab stop: arrows, Home and End move inside it. Spread
 * `item(i)` on every row's button and `list` on what holds them. */
export function useRovingList(count: number, start = 0): {
  list: { ref: RefObject<HTMLDivElement | null>; onKeyDown: (e: KeyboardEvent) => void };
  item: (i: number) => { "data-row": number; tabIndex: number; onFocus: () => void };
} {
  const ref = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const at = Math.min(Math.max(0, focused ?? start), Math.max(0, count - 1));
  return {
    list: {
      ref,
      onKeyDown: (e) => {
        const next = moveRovingIndex(at, count, e.key, "vertical");
        if (next === null) return;
        e.preventDefault();
        setFocused(next);
        ref.current?.querySelector<HTMLElement>(`[data-row="${next}"]`)?.focus();
      },
    },
    item: (i) => ({ "data-row": i, tabIndex: i === at ? 0 : -1, onFocus: () => setFocused(i) }),
  };
}
