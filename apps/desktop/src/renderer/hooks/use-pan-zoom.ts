import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { appZoom } from "../components/types";

export type View = { x: number; y: number; k: number };
export type Box = { x: number; y: number; w: number; h: number };

const clamp = (k: number): number => Math.max(0.05, Math.min(3, k));

/** Drag to move, wheel to zoom around the pointer, and a view that fits what is
 * drawn. Shared by the graph and the canvas. `view` turns drawing units into
 * pixels: `translate(x y) scale(k)`. */
export function usePanZoom(box: Box | null, opts: { maxFit: number; margin: number }): {
  ref: (el: HTMLDivElement | null) => void;
  view: View;
  /** It still shows everything: nothing was moved or zoomed since. */
  fitted: boolean;
  zoom: (factor: number) => void;
  fit: () => void;
  /** Moves so that a point of the drawing is in sight. */
  reveal: (x: number, y: number) => void;
  startPan: (e: PointerEvent) => void;
  /** The middle of what is on screen, in drawing units. */
  centre: () => { x: number; y: number };
} {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [own, setOwn] = useState<View | null>(null);

  useLayoutEffect(() => {
    if (!el) return;
    const read = (): void => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);

  const fitView = ((): View => {
    if (!box || size.w === 0) return { x: size.w / 2, y: size.h / 2, k: 1 };
    const k = clamp(Math.min(opts.maxFit, (size.w - opts.margin * 2) / Math.max(box.w, 1), (size.h - opts.margin * 2) / Math.max(box.h, 1)));
    return { k, x: size.w / 2 - (box.x + box.w / 2) * k, y: size.h / 2 - (box.y + box.h / 2) * k };
  })();
  const view = own ?? fitView;
  const now = useRef(view);
  now.current = view;

  const zoomAt = useCallback((cx: number, cy: number, factor: number): void => {
    const p = now.current;
    const k = clamp(p.k * factor);
    setOwn({ k, x: cx - ((cx - p.x) * k) / p.k, y: cy - ((cy - p.y) * k) / p.k });
  }, []);

  // React's own wheel handler can't stop the page from scrolling as well.
  useEffect(() => {
    if (!el) return;
    const wheel = (e: WheelEvent): void => {
      if (e.target instanceof Element && e.target.closest("textarea, .ovl")) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt((e.clientX - r.left) / appZoom(), (e.clientY - r.top) / appZoom(), e.deltaY < 0 ? 1.1 : 1 / 1.1);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [el, zoomAt]);

  return {
    ref, view, fitted: own === null,
    zoom: (factor) => zoomAt(size.w / 2, size.h / 2, factor),
    fit: () => setOwn(null),
    reveal: (x, y) => {
      const p = now.current;
      const sx = p.x + x * p.k;
      const sy = p.y + y * p.k;
      const EDGE = 60;
      if (sx > EDGE && sx < size.w - EDGE && sy > EDGE && sy < size.h - EDGE) return;
      setOwn({ k: p.k, x: size.w / 2 - x * p.k, y: size.h / 2 - y * p.k });
    },
    startPan: (e) => {
      if (e.button > 1) return;
      const z = appZoom();
      const from = { x: e.clientX, y: e.clientY, view: now.current };
      const move = (m: globalThis.PointerEvent): void =>
        setOwn({ ...from.view, x: from.view.x + (m.clientX - from.x) / z, y: from.view.y + (m.clientY - from.y) / z });
      const up = (): void => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    },
    centre: () => ({ x: (size.w / 2 - now.current.x) / now.current.k, y: (size.h / 2 - now.current.y) / now.current.k }),
  };
}

/** Index of the nearest point in the direction of an arrow key, or null. */
export function nearestTowards(points: { x: number; y: number }[], from: number, key: string): number | null {
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  const at = points[from];
  if (!dir || !at) return null;
  let best: number | null = null;
  let least = Infinity;
  points.forEach((p, i) => {
    const along = (p.x - at.x) * dir[0]! + (p.y - at.y) * dir[1]!;
    const across = Math.abs((p.x - at.x) * dir[1]!) + Math.abs((p.y - at.y) * dir[0]!);
    if (i === from || along <= 0) return;
    // Straight ahead counts for more than close by but off to the side.
    const cost = along + across * 2;
    if (cost < least) { least = cost; best = i; }
  });
  return best;
}
