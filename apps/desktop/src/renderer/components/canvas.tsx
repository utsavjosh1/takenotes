/**
 * The canvas: cards on an open surface, for `.canvas` files. `core/canvas/model`
 * reads, checks and changes the file; this only draws it. A canvas is an open
 * document like any other, so every change goes through `onEdit` and is saved,
 * kept and recovered by the same code as a note.
 *
 * Not here yet: the picture inside a picture card, a page preview inside a link
 * card, sound and PDF cards, and turning a canvas into an image.
 */
import { Button, EmptyState, IconButton, Input, Popover, Select, useToast } from "@takenotes/ui/dom";
import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import {
  addEdge, addFileNode, addGroupNode, addLinkNode, addTextNode, CANVAS_PRESET_COLORS, CANVAS_SIDES, deleteNode, emptyCanvas,
  groupSelected, isImageFileRef, moveNode, parseCanvasDoc, reconnectEdge, removeEdge, renameGroup, resizeNode, serializeCanvasDoc,
  setEdgeColor, setEdgeLabel, setNodeColor, setNodeFile, setNodeText,
  type CanvasDoc, type CanvasEdge, type CanvasNode, type CanvasOpResult, type CanvasSide,
} from "@takenotes/core/canvas/model";
import { fuzzyScore } from "@takenotes/core/commands/palette";
import { nearestTowards, usePanZoom } from "../hooks/use-pan-zoom";
import { Icon, type IconName } from "./icons";
import { appZoom, displayPath, noteName } from "./types";
import { ZoomControl } from "./zoom-control";

export { isCanvasPath } from "@takenotes/core/canvas/model";

/** The six colours a canvas file can name, by the numbers other apps use too. */
const COLORS: Record<string, { name: string; ink: string }> = {
  "1": { name: "Red", ink: "var(--graph-1)" },
  "2": { name: "Orange", ink: "color-mix(in srgb, var(--graph-1), var(--graph-2))" },
  "3": { name: "Yellow", ink: "var(--graph-2)" },
  "4": { name: "Green", ink: "var(--graph-3)" },
  "5": { name: "Cyan", ink: "var(--graph-6)" },
  "6": { name: "Purple", ink: "var(--graph-5)" },
};

/** A number follows the theme; a hex value is used as it is. */
function colorOf(color: string | undefined): string | undefined {
  return color?.startsWith("#") ? color : COLORS[color ?? ""]?.ink;
}

function port(n: CanvasNode, side: CanvasSide): { x: number; y: number } {
  if (side === "left") return { x: n.x, y: n.y + n.height / 2 };
  if (side === "right") return { x: n.x + n.width, y: n.y + n.height / 2 };
  if (side === "top") return { x: n.x + n.width / 2, y: n.y };
  return { x: n.x + n.width / 2, y: n.y + n.height };
}

/** The sides that face each other, so a new line takes the short way. */
function facing(a: CanvasNode, b: CanvasNode): { fromSide: CanvasSide; toSide: CanvasSide } {
  const dx = b.x + b.width / 2 - (a.x + a.width / 2);
  const dy = b.y + b.height / 2 - (a.y + a.height / 2);
  const gapX = Math.abs(dx) - (a.width + b.width) / 2;
  const gapY = Math.abs(dy) - (a.height + b.height) / 2;
  if (gapX >= gapY) return dx >= 0 ? { fromSide: "right", toSide: "left" } : { fromSide: "left", toSide: "right" };
  return dy >= 0 ? { fromSide: "bottom", toSide: "top" } : { fromSide: "top", toSide: "bottom" };
}

/** What a card is called in lists and by screen readers. */
function cardName(n: CanvasNode): string {
  if (n.type === "text") return n.text.trim().split("\n")[0]?.slice(0, 60) || "Empty card";
  if (n.type === "file") return isImageFileRef(n.file) ? displayPath(n.file).split("/").pop()! : noteName(n.file);
  if (n.type === "link") return n.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  return n.label || "Group";
}
const KIND: Record<CanvasNode["type"], string> = { text: "Text", file: "Note", link: "Link", group: "Group" };

/** A web or mail address, with https:// put in front when it was left out. */
function webAddress(typed: string): string | null {
  const url = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(typed) ? typed : `https://${typed}`;
  return URL.canParse(url) && OPENS.test(url) ? url : null;
}
const OPENS = /^(https?|mailto):/i;

/** Why a change was refused, for a person. */
function reason(error: string): string {
  if (/cap \d+ hit/.test(error)) return "This canvas is full. Start another one for more cards.";
  if (/relative path/.test(error)) return "That isn’t a file in this workspace.";
  if (/color/.test(error)) return "That isn’t a colour. Try one like #7c5cff.";
  return "That didn’t work, so nothing was changed.";
}

type Open =
  | { kind: "note" | "image" | "link"; at: DOMRect }
  | { kind: "colour" | "file" | "group" | "line"; at: DOMRect }
  | null;

export function CanvasEditor({ docKey, content, onEdit, onOpenNote, files }: {
  docKey: string;
  /** The text of the `.canvas` file as it is open now. */
  content: string;
  onEdit: (docKey: string, content: string) => void;
  onOpenNote: (rel: string) => void;
  /** Paths of the files in the workspace, to pick a note or a picture from. */
  files: string[];
}): JSX.Element {
  const toast = useToast();
  const first = useMemo(() => parseCanvasDoc(content), []);
  const [doc, setDoc] = useState<CanvasDoc>(() => (first.ok ? first.doc : emptyCanvas()));
  const [skipped, setSkipped] = useState(() => (first.ok ? first.errors.length : 0));
  const [unreadable, setUnreadable] = useState(() => !first.ok);
  const pushed = useRef(content);
  const latest = useRef(doc);
  latest.current = doc;
  const [sel, setSel] = useState<string[]>([]);
  const [lineSel, setLineSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(0);
  const cards = useRef<HTMLDivElement>(null);

  // Fits what was there on opening. Later changes must not move the view.
  const [fitBox, setFitBox] = useState(() => boundsOf(doc));
  const pan = usePanZoom(fitBox, { maxFit: 1, margin: 80 });
  const { view } = pan;

  // The file changed without us (on disk, or an older version came back).
  useEffect(() => {
    if (content === pushed.current) return;
    pushed.current = content;
    const r = parseCanvasDoc(content);
    setUnreadable(!r.ok);
    if (r.ok) { setDoc(r.doc); setSkipped(r.errors.length); }
    setSel([]);
    setLineSel(null);
    setEditing(null);
  }, [content]);

  const commit = (next: CanvasDoc): void => {
    const json = serializeCanvasDoc(next);
    pushed.current = json;
    setDoc(next);
    setSkipped(0);
    setError(null);
    onEdit(docKey, json);
  };
  /** Applies a change, or says why it was refused. */
  const apply = (r: CanvasOpResult): string | null => {
    if (!r.ok) { setError(reason(r.error)); return null; }
    commit(r.doc);
    return r.id ?? "";
  };

  const byId = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc]);
  const node = sel.length > 0 ? byId.get(sel[sel.length - 1]!) ?? null : null;
  const line = lineSel === null ? null : doc.edges.find((e) => e.id === lineSel) ?? null;
  const colour = line ? line.color : node && "color" in node ? node.color : undefined;
  // Groups first: they lie under the cards, and the keyboard meets them first.
  const order = useMemo(() => [...doc.nodes.filter((n) => n.type === "group"), ...doc.nodes.filter((n) => n.type !== "group")], [doc]);
  const groups = order.filter((n) => n.type === "group").length;
  const at = Math.min(focused, Math.max(0, order.length - 1));

  const clear = (): void => { setSel([]); setLineSel(null); setEditing(null); setFrom(null); };
  const focusCard = (id: string): void => { requestAnimationFrame(() => cards.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })); };

  /** The nearest free place to the middle of what is on screen. */
  const place = (w: number, h: number): { x: number; y: number; width: number; height: number } => {
    const c = pan.centre();
    const GAP = 24;
    const free = (x: number, y: number): boolean => !doc.nodes.some((n) =>
      x < n.x + n.width + GAP && n.x < x + w + GAP && y < n.y + n.height + GAP && n.y < y + h + GAP);
    let x = Math.round(c.x - w / 2);
    let y = Math.round(c.y - h / 2);
    // Outwards in rings of eight, until nothing is underneath.
    search: for (let ring = 1; ring <= 40 && !free(x, y); ring++) {
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const tx = Math.round(c.x - w / 2 + dx * ring * 48);
        const ty = Math.round(c.y - h / 2 + dy * ring * 48);
        if (free(tx, ty)) { x = tx; y = ty; break search; }
      }
    }
    return { x, y, width: w, height: h };
  };
  const added = (r: CanvasOpResult, edit = false): void => {
    const id = apply(r);
    setOpen(null);
    if (!id) return;
    setSel([id]);
    setLineSel(null);
    if (edit) setEditing(id);
    else focusCard(id);
  };

  const press = (id: string, more: boolean): void => {
    if (from !== null) {
      const a = byId.get(from);
      const b = byId.get(id);
      setFrom(null);
      if (!a || !b || a === b) return;
      const made = apply(addEdge(doc, { fromNode: from, toNode: id, ...facing(a, b) }));
      if (made) { setLineSel(made); setSel([]); }
      return;
    }
    setLineSel(null);
    setSel((s) => (more ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]));
  };

  /** Follows the pointer from here; `end` gets the whole way, in drawing units. */
  const follow = (e: PointerEvent, step: (dx: number, dy: number) => void, end: (dx: number, dy: number) => void): void => {
    const unit = view.k * appZoom();
    const x = e.clientX;
    const y = e.clientY;
    let moved = false;
    const by = (m: globalThis.PointerEvent): [number, number] => [(m.clientX - x) / unit, (m.clientY - y) / unit];
    const move = (m: globalThis.PointerEvent): void => {
      // A shaky click is not a move, and must not change the file.
      if (!moved && Math.hypot(m.clientX - x, m.clientY - y) < 4) return;
      moved = true;
      step(...by(m));
    };
    const up = (m: globalThis.PointerEvent): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (moved) end(...by(m));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const show = (id: string, change: Partial<CanvasNode>): void =>
    setDoc((d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, ...change } as CanvasNode : n)) }));
  const startMove = (e: PointerEvent, n: CanvasNode): void => {
    if (e.button !== 0) return;
    e.stopPropagation();
    press(n.id, e.shiftKey);
    if (e.shiftKey || from !== null) return;
    follow(e, (dx, dy) => show(n.id, { x: n.x + dx, y: n.y + dy }),
      (dx, dy) => apply(moveNode(latest.current, n.id, Math.round(n.x + dx), Math.round(n.y + dy))));
  };
  const startResize = (e: PointerEvent, n: CanvasNode): void => {
    e.stopPropagation();
    const w = (dx: number): number => Math.round(Math.max(80, n.width + dx));
    const h = (dy: number): number => Math.round(Math.max(48, n.height + dy));
    follow(e, (dx, dy) => show(n.id, { width: w(dx), height: h(dy) }), (dx, dy) => apply(resizeNode(latest.current, n.id, w(dx), h(dy))));
  };

  const remove = (): void => {
    if (line) {
      apply(removeEdge(doc, line.id));
      setLineSel(null);
      toast.show("Line removed.", { undo: { run: () => commit({ ...latest.current, edges: [...latest.current.edges, line] }) } });
      return;
    }
    const gone = new Set(sel);
    if (gone.size === 0) return;
    const nodes = doc.nodes.filter((n) => gone.has(n.id));
    const edges = doc.edges.filter((e) => gone.has(e.fromNode) || gone.has(e.toNode));
    let next = doc;
    for (const id of sel) {
      const r = deleteNode(next, id);
      if (r.ok) next = r.doc;
    }
    commit(next);
    clear();
    // The keyboard goes on from a card that is left, not from the top of the window.
    requestAnimationFrame(() => cards.current?.querySelector<HTMLElement>('[data-card][tabindex="0"]')?.focus({ preventScroll: true }));
    toast.show(nodes.length === 1 ? `${KIND[nodes[0]!.type]} removed from the canvas.` : `${nodes.length} cards removed from the canvas.`, {
      undo: {
        run: () => {
          const now = latest.current;
          const all = [...now.nodes, ...nodes.filter((n) => !now.nodes.some((m) => m.id === n.id))];
          const has = new Set(all.map((n) => n.id));
          commit({ nodes: all, edges: [...now.edges, ...edges.filter((e) => has.has(e.fromNode) && has.has(e.toNode) && !now.edges.some((m) => m.id === e.id))] });
        },
      },
    });
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof Element && e.target.closest("textarea, input, select")) return;
    if (e.key === "Escape" && (from !== null || sel.length > 0 || line)) { e.stopPropagation(); clear(); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && (sel.length > 0 || line)) { e.preventDefault(); e.stopPropagation(); remove(); return; }
    const card = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-card]") : null;
    const n = card && byId.get(card.dataset.card!);
    if (!n) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const again = sel.length === 1 && sel[0] === n.id && from === null;
      if (again && n.type === "text") setEditing(n.id);
      else if (again && n.type === "file" && !isImageFileRef(n.file)) onOpenNote(n.file);
      else press(n.id, e.shiftKey);
      return;
    }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    if (e.altKey) { apply(moveNode(doc, n.id, n.x + step[0]! * 16, n.y + step[1]! * 16)); return; }
    const next = nearestTowards(order.map((m) => ({ x: m.x + m.width / 2, y: m.y + m.height / 2 })), at, e.key);
    if (next === null) return;
    const to = order[next]!;
    pan.reveal(to.x + to.width / 2, to.y + to.height / 2);
    focusCard(to.id);
  };

  if (unreadable) {
    return (
      <EmptyState className="pane-empty" title="This canvas can’t be read" description="The file is damaged or isn’t a canvas. It hasn’t been changed. Starting again replaces what is in it."
        actions={<Button variant="danger" onClick={() => { setUnreadable(false); clear(); commit(emptyCanvas()); }}>Start an empty canvas</Button>} />
    );
  }

  const middle = line && byId.has(line.fromNode) && byId.has(line.toNode)
    ? (() => {
      const a = port(byId.get(line.fromNode)!, line.fromSide ?? "right");
      const b = port(byId.get(line.toNode)!, line.toSide ?? "left");
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    })() : null;
  const bar = node && from === null ? { x: node.x + node.width / 2, y: node.y - (node.type === "group" ? 28 : 0) } : middle;
  const sheet = (kind: NonNullable<Open>["kind"]) => (e: { currentTarget: HTMLElement }): void => setOpen({ kind, at: e.currentTarget.getBoundingClientRect() });

  const drawn = order.map((n, i) => (
    <CanvasCard key={n.id} node={n} selected={sel.includes(n.id)} editing={editing === n.id} stop={i === at}
      onFocus={() => setFocused(i)}
      onPointerDown={(e) => startMove(e, n)}
      onResize={(e) => startResize(e, n)}
      onDoubleClick={() => { if (n.type === "text") setEditing(n.id); else if (n.type === "file" && !isImageFileRef(n.file)) onOpenNote(n.file); }}
      onText={(text) => apply(setNodeText(doc, n.id, text))}
      onDone={() => { setEditing(null); focusCard(n.id); }} />
  ));

  return (
    <div className={`canvas${from !== null ? " is-connecting" : ""}`} ref={pan.ref} onKeyDown={onKeyDown}
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.k}px ${24 * view.k}px` }}
      onPointerDown={(e) => { if (e.target instanceof Element && e.target.closest(".ovl, .ui-popover")) return; clear(); pan.startPan(e); }}>
      {doc.nodes.length === 0 && <EmptyState className="pane-empty canvas-empty" title="An empty canvas" description="Add a card from the bar below. Drag to move around, and scroll to zoom." />}

      <div className="canvas-layer" ref={cards} role="group" aria-label={`Canvas with ${doc.nodes.length} ${doc.nodes.length === 1 ? "card" : "cards"}`}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        {drawn.slice(0, groups)}
        <svg className="canvas-lines" aria-hidden="true">
          <defs>
            <marker id="canvas-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="context-stroke" strokeWidth="1.5" />
            </marker>
          </defs>
          {doc.edges.map((e) => {
            const a = byId.get(e.fromNode);
            const b = byId.get(e.toNode);
            if (!a || !b) return null;
            const p = port(a, e.fromSide ?? "right");
            const q = port(b, e.toSide ?? "left");
            const d = curve(p, e.fromSide ?? "right", q, e.toSide ?? "left");
            return (
              <g key={e.id} className={`c-line${lineSel === e.id ? " is-on" : ""}`} onPointerDown={(ev) => { ev.stopPropagation(); setSel([]); setEditing(null); setLineSel(e.id); }}>
                <path className="c-line-hit" d={d} />
                <path className="c-line-ink" d={d} style={e.color && lineSel !== e.id ? { stroke: colorOf(e.color) } : undefined}
                  markerStart={e.fromEnd === "arrow" ? "url(#canvas-arrow)" : undefined} markerEnd={e.toEnd === "none" ? undefined : "url(#canvas-arrow)"} />
                {e.label && <text x={(p.x + q.x) / 2} y={(p.y + q.y) / 2 - 6} textAnchor="middle">{e.label.length > 40 ? `${e.label.slice(0, 39)}…` : e.label}</text>}
              </g>
            );
          })}
        </svg>
        {drawn.slice(groups)}
      </div>

      {bar && (
        <div className="ovl canvas-bar" role="toolbar" aria-label={line ? "This line" : sel.length > 1 ? "These cards" : "This card"}
          style={{ insetInlineStart: view.x + bar.x * view.k, insetBlockStart: Math.max(56, view.y + bar.y * view.k - 10) }}>
          {sel.length === 1 && node?.type === "file" && !isImageFileRef(node.file) && <Tool icon="file" onClick={() => onOpenNote(node.file)}>Open note</Tool>}
          {sel.length === 1 && node?.type === "link" && OPENS.test(node.url) && <Tool icon="link" onClick={() => window.open(node.url, "_blank", "noopener")}>Open link</Tool>}
          {sel.length === 1 && node?.type === "text" && <Tool icon="edit" onClick={() => setEditing(node.id)}>Edit</Tool>}
          {sel.length === 1 && node?.type === "group" && <Tool icon="edit" onClick={sheet("group")}>Rename</Tool>}
          {sel.length === 1 && node?.type === "file" && <Tool icon="edit" onClick={sheet("file")}>Change</Tool>}
          {sel.length > 1 && <Tool icon="canvas" onClick={() => added(groupSelected(doc, sel, "Group"))}>Group these {sel.length}</Tool>}
          {line && <Tool icon="edit" onClick={sheet("line")}>Edit line</Tool>}
          {(line || (sel.length === 1 && node?.type !== "group")) && <Button variant="ghost" onClick={sheet("colour")}><span className="canvas-ink" style={{ background: colorOf(colour) }} /><span>Colour</span></Button>}
          {sel.length === 1 && doc.nodes.length > 1 && node && <Tool icon="graph" onClick={() => { setFrom(node.id); focusCard(node.id); }}>Connect</Tool>}
          <Tool icon="trash" onClick={remove}>Remove</Tool>
        </div>
      )}

      {(from !== null || error !== null || skipped > 0) && (
        <p className="ovl canvas-note" role="status">
          {from !== null ? "Choose the card to connect to. Esc cancels."
            : error ?? `${skipped} ${skipped === 1 ? "thing" : "things"} in this file can’t be shown. Changing the canvas removes ${skipped === 1 ? "it" : "them"} from the file.`}
          {from === null && error !== null && <IconButton size="sm" label="Close" onClick={() => setError(null)}><Icon name="x" /></IconButton>}
        </p>
      )}

      <div className="ovl canvas-tools" role="toolbar" aria-label="Add to the canvas">
        <Tool icon="edit" onClick={() => added(addTextNode(doc, { ...place(260, 120), text: "" }), true)}>Text</Tool>
        <Tool icon="file" menu onClick={sheet("note")}>Note</Tool>
        <Tool icon="image" menu onClick={sheet("image")}>Picture</Tool>
        <Tool icon="link" menu onClick={sheet("link")}>Link</Tool>
        <Tool icon="canvas" onClick={() => added(addGroupNode(doc, { ...place(420, 300), label: "Group" }))}>Group</Tool>
      </div>
      <ZoomControl zoom={pan.zoom} fitted={pan.fitted} fit={() => { setFitBox(boundsOf(doc)); pan.fit(); }} />

      {open && (
        <Popover anchor={open.at} label={SHEETS[open.kind]} onClose={() => setOpen(null)}
          placement={open.kind === "note" || open.kind === "image" || open.kind === "link" ? "top-start" : "bottom-start"}>
          {(open.kind === "note" || open.kind === "image") && (
            <FilePicker files={files} pictures={open.kind === "image"} onPick={(file) => added(addFileNode(doc, { ...place(260, 80), file }))} />
          )}
          {open.kind === "link" && (
            <OneField label="Web address" placeholder="https://" action="Add" onDone={(typed) => {
              const url = webAddress(typed);
              if (url) added(addLinkNode(doc, { ...place(300, 56), url }));
              else { setOpen(null); setError("That isn’t a web address. It should start with https://"); }
            }} />
          )}
          {open.kind === "group" && node?.type === "group" && (
            <OneField label="Name of the group" start={node.label ?? ""} action="Rename" onDone={(name) => { apply(renameGroup(doc, node.id, name)); setOpen(null); }} />
          )}
          {open.kind === "file" && node?.type === "file" && (
            <FilePicker files={files} pictures={isImageFileRef(node.file)} part={node.subpath ?? ""}
              onPart={(part) => { apply(setNodeFile(doc, node.id, node.file, part || undefined)); setOpen(null); }}
              onPick={(file) => { apply(setNodeFile(doc, node.id, file, file === node.file ? node.subpath : undefined)); setOpen(null); }} />
          )}
          {open.kind === "colour" && (
            <Colours value={colour}
              onPick={(c) => { if (line) apply(setEdgeColor(doc, line.id, c)); else if (node) apply(setNodeColor(doc, node.id, c)); setOpen(null); }} />
          )}
          {open.kind === "line" && line && <LineOptions line={line} doc={doc} onChange={apply} />}
        </Popover>
      )}
    </div>
  );
}

const SHEETS: Record<NonNullable<Open>["kind"], string> = {
  note: "Add a note", image: "Add a picture", link: "Add a link", colour: "Colour", file: "Change this card", group: "Rename the group", line: "This line",
};

function boundsOf(doc: CanvasDoc): { x: number; y: number; w: number; h: number } | null {
  if (doc.nodes.length === 0) return null;
  const x = Math.min(...doc.nodes.map((n) => n.x));
  const y = Math.min(...doc.nodes.map((n) => n.y));
  return { x, y, w: Math.max(...doc.nodes.map((n) => n.x + n.width)) - x, h: Math.max(...doc.nodes.map((n) => n.y + n.height)) - y };
}

const OUT: Record<CanvasSide, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
/** A soft line that leaves and arrives straight. */
function curve(p: { x: number; y: number }, from: CanvasSide, q: { x: number; y: number }, to: CanvasSide): string {
  const bend = Math.min(120, Math.max(24, Math.hypot(q.x - p.x, q.y - p.y) / 2.5));
  const [ax, ay] = OUT[from];
  const [bx, by] = OUT[to];
  return `M ${p.x} ${p.y} C ${p.x + ax * bend} ${p.y + ay * bend} ${q.x + bx * bend} ${q.y + by * bend} ${q.x} ${q.y}`;
}

function Tool({ icon, menu, onClick, children }: { icon: IconName; menu?: boolean; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; children: ReactNode }): JSX.Element {
  return <Button variant="ghost" onClick={onClick} {...(menu ? { "aria-haspopup": "dialog" } : {})}><Icon name={icon} /><span>{children}</span></Button>;
}

function CanvasCard({ node: n, selected, editing, stop, onFocus, onPointerDown, onResize, onDoubleClick, onText, onDone }: {
  node: CanvasNode;
  selected: boolean;
  editing: boolean;
  /** The one card Tab stops at. */
  stop: boolean;
  onFocus: () => void;
  onPointerDown: (e: PointerEvent) => void;
  onResize: (e: PointerEvent) => void;
  onDoubleClick: () => void;
  onText: (text: string) => void;
  onDone: () => void;
}): JSX.Element {
  const style = { insetInlineStart: n.x, insetBlockStart: n.y, inlineSize: n.width, blockSize: n.height, ...("color" in n && n.color ? { borderColor: colorOf(n.color) } : {}) };
  if (n.type === "text" && editing) {
    return (
      <textarea className="c-card is-on" style={style} autoFocus aria-label="Text of this card" placeholder="Write something" value={n.text}
        onChange={(e) => onText(e.target.value)} onPointerDown={(e) => e.stopPropagation()} onBlur={onDone}
        onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }} />
    );
  }
  const picture = n.type === "file" && isImageFileRef(n.file);
  return (
    <div data-card={n.id} role="button" tabIndex={stop ? 0 : -1} aria-pressed={selected}
      aria-label={`${picture ? "Picture" : KIND[n.type]}: ${cardName(n)}`} title={n.type === "file" ? displayPath(n.file) : n.type === "link" ? n.url : undefined}
      className={`${n.type === "group" ? "c-group" : "c-card"}${selected ? " is-on" : ""}`} style={style}
      onFocus={onFocus} onPointerDown={onPointerDown} onDoubleClick={onDoubleClick}>
      {n.type === "group" && <span className="c-group-name">{cardName(n)}</span>}
      {n.type === "text" && (n.text ? <span className="c-text">{n.text}</span> : <span className="muted">Empty card</span>)}
      {(n.type === "file" || n.type === "link") && (
        <span className="c-ref"><Icon name={n.type === "link" ? "link" : picture ? "image" : "file"} />
          <span><b>{cardName(n)}</b>{n.type === "file" && <small>{n.subpath ? n.subpath.replace(/^#\^?/, "") : displayPath(n.file).split("/").slice(0, -1).join("/")}</small>}</span>
        </span>
      )}
      <span className="c-resize" aria-hidden="true" onPointerDown={onResize} />
    </div>
  );
}

/** One line to fill in, with its button. */
function OneField({ label, start = "", placeholder, action, onDone }: { label: string; start?: string; placeholder?: string; action: string; onDone: (value: string) => void }): JSX.Element {
  const [value, setValue] = useState(start);
  return (
    <form className="canvas-sheet canvas-sheet--row" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onDone(value.trim()); }}>
      <Input aria-label={label} placeholder={placeholder ?? label} value={value} onFocus={(e) => e.target.select()} onChange={(e) => setValue(e.target.value)} />
      <Button type="submit" variant="primary" disabled={!value.trim()}>{action}</Button>
    </form>
  );
}

/** Type a few letters, then choose. Also sets the part of a note a card points at. */
function FilePicker({ files, pictures, onPick, part, onPart }: {
  files: string[]; pictures: boolean; onPick: (file: string) => void;
  part?: string; onPart?: (part: string) => void;
}): JSX.Element {
  const [text, setText] = useState("");
  const [heading, setHeading] = useState(part ?? "");
  const hits = useMemo(() => {
    const pool = files.filter((f) => (pictures ? isImageFileRef(f) : /\.(md|markdown)$/i.test(f)));
    if (!text.trim()) return pool.slice(0, 7);
    return pool.map((f) => ({ f, s: fuzzyScore(displayPath(f), text.trim()) })).filter((x) => x.s !== null && x.s > 0)
      .sort((a, b) => b.s! - a.s!).slice(0, 7).map((x) => x.f);
  }, [files, pictures, text]);
  return (
    <div className="canvas-sheet">
      <Input type="search" aria-label={pictures ? "Find a picture" : "Find a note"} placeholder={pictures ? "Find a picture" : "Find a note"} value={text}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
          if (e.key !== "Enter" || !hits[0]) return;
          // Closing gives the focus back to the button, which would take this same key press.
          e.preventDefault();
          onPick(hits[0]);
        }} />
      <div className="canvas-picks">
      {hits.length === 0 && <p className="muted">{pictures ? "No picture in this workspace matches." : "No note matches."}</p>}
      {hits.map((f) => (
        <button key={f} type="button" className="canvas-pick" title={displayPath(f)} onClick={() => onPick(f)}>
          <span>{pictures ? displayPath(f).split("/").pop() : noteName(f)}</span><small>{displayPath(f).split("/").slice(0, -1).join("/")}</small>
        </button>
      ))}
      </div>
      {onPart && !pictures && (
        <form className="canvas-sheet--row" onSubmit={(e) => { e.preventDefault(); onPart(heading.trim()); }}>
          <Input aria-label="Heading in the note" placeholder="#Heading, if you want one" value={heading} onChange={(e) => setHeading(e.target.value)} />
          <Button type="submit">Set</Button>
        </form>
      )}
    </div>
  );
}

function Colours({ value, onPick }: { value: string | undefined; onPick: (c: string | undefined) => void }): JSX.Element {
  const [own, setOwn] = useState(value?.startsWith("#") ? value : "");
  return (
    <div className="canvas-sheet">
      <div className="canvas-swatches">
        <button type="button" aria-pressed={!value} aria-label="No colour" title="No colour" onClick={() => onPick(undefined)}><Icon name="x" /></button>
        {CANVAS_PRESET_COLORS.map((c) => (
          <button key={c} type="button" aria-pressed={value === c} aria-label={COLORS[c]!.name} title={COLORS[c]!.name} onClick={() => onPick(c)}><span style={{ background: colorOf(c) }} /></button>
        ))}
      </div>
      <form className="canvas-sheet--row" onSubmit={(e) => { e.preventDefault(); if (own.trim()) onPick(own.trim()); }}>
        <Input aria-label="Your own colour" placeholder="Your own, like #7c5cff" value={own} onChange={(e) => setOwn(e.target.value)} />
        <Button type="submit" disabled={!own.trim()}>Use</Button>
      </form>
    </div>
  );
}

const SIDES: Record<CanvasSide, string> = { top: "Top", right: "Right", bottom: "Bottom", left: "Left" };

function LineOptions({ line, doc, onChange }: { line: CanvasEdge; doc: CanvasDoc; onChange: (r: CanvasOpResult) => void }): JSX.Element {
  const [label, setLabel] = useState(line.label ?? "");
  const set = (change: Parameters<typeof reconnectEdge>[2]): void => onChange(reconnectEdge(doc, line.id, change));
  const cards = (
    <>{doc.nodes.map((n) => <option key={n.id} value={n.id}>{cardName(n)}</option>)}</>
  );
  const sides = <>{CANVAS_SIDES.map((s) => <option key={s} value={s}>{SIDES[s]}</option>)}</>;
  const arrows = `${line.fromEnd ?? "none"}-${line.toEnd ?? "arrow"}`;
  return (
    <div className="canvas-sheet canvas-line">
      <label>Words on the line
        <Input value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") onChange(setEdgeLabel(doc, line.id, label.trim())); }}
          onBlur={() => { if (label.trim() !== (line.label ?? "")) onChange(setEdgeLabel(doc, line.id, label.trim())); }} />
      </label>
      <label>Arrow
        <Select value={arrows} onChange={(e) => { const [fromEnd, toEnd] = e.target.value.split("-") as ["none" | "arrow", "none" | "arrow"]; set({ fromEnd, toEnd }); }}>
          <option value="none-arrow">At the end</option><option value="arrow-none">At the start</option>
          <option value="arrow-arrow">At both ends</option><option value="none-none">None</option>
        </Select>
      </label>
      <label>From <span className="canvas-sheet--row">
        <Select aria-label="From this card" value={line.fromNode} onChange={(e) => set({ fromNode: e.target.value })}>{cards}</Select>
        <Select aria-label="Leaves on this side" value={line.fromSide ?? "right"} onChange={(e) => set({ fromSide: e.target.value as CanvasSide })}>{sides}</Select>
      </span></label>
      <label>To <span className="canvas-sheet--row">
        <Select aria-label="To this card" value={line.toNode} onChange={(e) => set({ toNode: e.target.value })}>{cards}</Select>
        <Select aria-label="Arrives on this side" value={line.toSide ?? "left"} onChange={(e) => set({ toSide: e.target.value as CanvasSide })}>{sides}</Select>
      </span></label>
    </div>
  );
}
