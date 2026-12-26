import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { placeOverlay, type Placement, type Rect } from "../overlays";

export type Anchor = Rect | { x: number; y: number };
/** A button's DOMRect has x and y too, so `left` decides which one it is. */
export const toRect = (a: Anchor): Rect => ("left" in a ? a : { left: a.x, top: a.y, width: 0, height: 0 });

/** Shared by Menu and Popover: place next to the anchor once measured, close on
 * Escape or a press outside, and give focus back to whatever opened it. */
export function useOverlay(ref: RefObject<HTMLElement | null>, opts: {
  anchor: Anchor; placement?: Placement; onClose: () => void; focusFirst?: string;
  /** The button that toggles this. A press on it is left to its own click, or the click would open it again. */
  trigger?: RefObject<HTMLElement | null>;
}) {
  const { anchor, placement = "bottom-start", onClose, focusFirst, trigger } = opts;
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const opener = useRef<Element | null>(null);
  const at = toRect(anchor);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const { left, top } = placeOverlay(at, { width: box.width, height: box.height },
      { width: window.innerWidth, height: window.innerHeight }, placement);
    // Measured in screen px; the zoom inside the app multiplies what is written here.
    const zoom = el.currentCSSZoom ?? 1;
    setPos({ left: left / zoom, top: top / zoom });
  }, [at.left, at.top, placement]);

  // It is hidden until it has a place, and a hidden element can't take focus.
  const placed = pos !== null;
  useEffect(() => {
    if (!placed) return;
    const el = ref.current;
    (focusFirst ? el?.querySelector<HTMLElement>(focusFirst) : el)?.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    opener.current = document.activeElement;
    const el = ref.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close.current(); }
    };
    const onDown = (e: MouseEvent) => { if (el && !el.contains(e.target as Node) && !trigger?.current?.contains(e.target as Node)) close.current(); };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown, true);
      // What was chosen may have put the focus somewhere already, such as a name field.
      const now = document.activeElement;
      if (now && now !== document.body && !el?.contains(now)) return;
      const back = opener.current;
      if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    };
  }, []);

  return { style: pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" as const } };
}
