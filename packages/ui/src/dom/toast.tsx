import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { emptyToasts, toastDuration, toastReducer, type ToastItem, type ToastKind, type ToastState } from "../overlays";
import { Icon } from "./icon";

export type ToastOptions = {
  kind?: ToastKind;
  /** A real undo: `run` must restore the previous state. */
  undo?: { label?: string; run: () => void };
};
type ToastApi = { show: (text: string, options?: ToastOptions) => void };

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast needs a ToastProvider above it.");
  return api;
}

/** One message with its own clock. The clock stops while any message is
 * pointed at or focused, and goes on with the time that was left. */
function Toast({ item, paused, onEnd, onUndo }: { item: ToastItem; paused: boolean; onEnd: (id: number) => void; onUndo: (id: number) => void }) {
  const left = useRef(toastDuration(item));
  useEffect(() => {
    if (paused) return;
    const from = Date.now();
    const t = setTimeout(() => onEnd(item.id), left.current);
    return () => { clearTimeout(t); left.current = Math.max(0, left.current - (Date.now() - from)); };
  }, [item.id, paused, onEnd]);
  const error = item.kind === "error";
  return <div className={`ui-toast${error ? " ui-toast--error" : ""}`} role={error ? "alert" : "status"}>
    {error && <Icon name="warn" size="sm" />}
    <span>{item.text}</span>
    {item.undoLabel && <button type="button" className="ui-toast-undo" onClick={() => onUndo(item.id)}>{item.undoLabel}</button>}
  </div>;
}

/** Short messages at the foot of the window, in the middle. They show at once
 * and wait while someone points at them. `above` names what they must not
 * cover, such as the status bar: they sit over the highest of those. */
export function ToastProvider({ children, above }: { children: ReactNode; above?: string }) {
  const store = useRef<ToastState>(emptyToasts);
  const undos = useRef(new Map<number, () => void>());
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<ToastState>(emptyToasts);
  const [paused, setPaused] = useState(false);
  const [bottom, setBottom] = useState<number | null>(null);

  const apply = useCallback((next: ToastState) => {
    store.current = next;
    const alive = new Set(next.items.map((t) => t.id));
    for (const id of undos.current.keys()) if (!alive.has(id)) undos.current.delete(id);
    // The message under the pointer may be the one that went.
    if (next.items.length === 0) setPaused(false);
    setState(next);
  }, []);
  const end = useCallback((id: number) => apply(toastReducer(store.current, { type: "end", id })), [apply]);
  const undo = useCallback((id: number) => {
    const run = undos.current.get(id);
    end(id);
    run?.();
  }, [end]);

  const show = useCallback((text: string, options: ToastOptions = {}) => {
    const id = store.current.nextId;
    if (options.undo) undos.current.set(id, options.undo.run);
    apply(toastReducer(store.current, {
      type: "push", text, ...(options.kind ? { kind: options.kind } : {}),
      ...(options.undo ? { undoLabel: options.undo.label ?? "Undo" } : {}),
    }));
  }, [apply]);

  // As a popover the messages are drawn over an open dialog too. It is opened
  // again for each new one, because the last thing opened is on top.
  const newest = state.items.at(-1)?.id ?? null;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (newest === null) return;
    const zoom = el.currentCSSZoom ?? 1;
    const tops = above ? [...document.querySelectorAll(above)].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top) : [];
    setBottom(tops.length > 0 ? (window.innerHeight - Math.min(...tops)) / zoom : null);
    el.showPopover();
  }, [newest, above]);

  const api = useMemo(() => ({ show }), [show]);
  return <ToastContext.Provider value={api}>
    {children}
    <div ref={box} popover="manual" className="ui-toasts" style={bottom === null ? undefined : { insetBlockEnd: bottom }}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      {state.items.map((t) => <Toast key={t.id} item={t} paused={paused} onEnd={end} onUndo={undo} />)}
    </div>
  </ToastContext.Provider>;
}
