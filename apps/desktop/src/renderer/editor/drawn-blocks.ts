import { syntaxTree } from "@codemirror/language";
import { Prec, StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, keymap, ViewPlugin, WidgetType } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { diagramDrawer } from "./diagrams";
import { mathsDrawer } from "./maths";

/**
 * Blocks that are shown as a drawing: formulas on lines of their own, and diagrams.
 *
 * The drawing stands where the text is, and the text comes back, with the
 * drawing under it, while the caret is in it. Only what is shown changes.
 */

export type Drawer = {
  ready(): boolean;
  load(): Promise<void>;
  /** Draws into the element, or throws when the text has a mistake. */
  draw(source: string, into: HTMLElement): void | Promise<void>;
  /** What to say, in plain words, when it can't be drawn. */
  problem(error: unknown): string;
  /** The colours it draws with: it draws again when they change. */
  look?(): string;
};
export type DrawnKind = "maths" | "diagram";
const DRAWERS: Record<DrawnKind, Drawer> = { maths: mathsDrawer, diagram: diagramDrawer };
const FENCES: Record<string, DrawnKind> = { math: "maths", katex: "maths", mermaid: "diagram", mmd: "diagram" };

export type DrawnBlock = {
  kind: DrawnKind;
  /** Whole lines. */
  from: number;
  to: number;
  source: string;
  /** Where the caret goes to change the first and the last line. */
  first: number;
  last: number;
  /** In how many lists it stands. */
  outer: number;
  quoted: boolean;
};

/** Every block of the note that can be drawn. */
export function findDrawnBlocks(state: EditorState): DrawnBlock[] {
  const out: DrawnBlock[] = [];
  const { doc } = state;
  let outer = 0;
  let quotes = 0;
  const add = (node: SyntaxNode, kind: DrawnKind, source: string): void => {
    const top = doc.lineAt(node.from);
    const end = doc.lineAt(node.to);
    // Beside a list mark it has to stay in the line.
    if (source.trim() === "" || /[^\s>]/.test(state.sliceDoc(top.from, node.from)) || state.sliceDoc(node.to, end.to).trim() !== "") return;
    const oneLine = top.number === end.number;
    out.push({
      kind, source, from: top.from, to: end.to, outer, quoted: quotes > 0,
      first: oneLine ? node.from + 2 : doc.line(top.number + 1).to,
      last: oneLine ? node.to - 2 : doc.line(end.number - 1).to,
    });
  };
  syntaxTree(state).iterate({
    enter: (ref) => {
      if (ref.name === "ListItem") { outer += 1; return; }
      if (ref.name === "Blockquote") { quotes += 1; return; }
      if (ref.name === "BlockMath") {
        const marks = ref.node.getChildren("MathMark");
        if (marks.length === 2) add(ref.node, "maths", state.sliceDoc(marks[0]!.to, marks[1]!.from).replace(/\n[ \t>]*/g, "\n").trim());
        return false;
      }
      if (ref.name === "FencedCode") {
        const info = ref.node.getChild("CodeInfo");
        const kind = info ? FENCES[/^\{?\.?(\w*)/.exec(state.sliceDoc(info.from, info.to))![1]!.toLowerCase()] : undefined;
        const fences = ref.node.getChildren("CodeMark");
        if (kind && fences.length === 2) add(ref.node, kind, ref.node.getChildren("CodeText").map((t) => state.sliceDoc(t.from, t.to)).join(""));
        return false;
      }
      return ref.name === "Document" || ref.name === "BulletList" || ref.name === "OrderedList" ? undefined : false;
    },
    leave: (ref) => {
      if (ref.name === "ListItem") outer -= 1;
      else if (ref.name === "Blockquote") quotes -= 1;
    },
  });
  return out;
}

/** How high each drawing was, so that the page doesn't jump when it comes back. */
const heights = new Map<string, number>();

class DrawnWidget extends WidgetType {
  constructor(readonly block: DrawnBlock, readonly editing: boolean, readonly look: string) { super(); }
  private get key(): string { return `${this.block.kind}|${this.editing}|${this.block.source}`; }
  eq(other: DrawnWidget): boolean {
    return other.key === this.key && other.look === this.look && other.block.outer === this.block.outer && other.block.quoted === this.block.quoted;
  }
  get estimatedHeight(): number { return heights.get(this.key) ?? -1; }
  ignoreEvent(): boolean { return true; }

  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("div");
    this.dress(wrap);
    wrap.append(document.createElement("div"));
    void this.show(wrap, view);
    wrap.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      // The bar that moves a wide drawing sideways stays usable.
      const box = e.target instanceof HTMLElement && e.target.matches(".wys-drawn-body, pre") ? e.target : null;
      if (box && e.clientY - box.getBoundingClientRect().top > box.clientHeight) return;
      e.preventDefault();
      const at = view.posAtDOM(wrap);
      const block = view.state.field(drawnField, false)?.blocks.find((b) => at >= b.from && at <= b.to);
      if (block) view.dispatch({ selection: { anchor: block.first }, scrollIntoView: true });
      view.focus();
    });
    return wrap;
  }

  /** The same drawing with new text: the old one stays until the new is there. */
  updateDOM(wrap: HTMLElement, view: EditorView, from: DrawnWidget): boolean {
    if (from.block.kind !== this.block.kind || from.editing !== this.editing) return false;
    this.dress(wrap);
    void this.show(wrap, view);
    return true;
  }

  private dress(wrap: HTMLElement): void {
    wrap.className = `wys-drawn wys-drawn-${this.block.kind}${this.editing ? " is-editing" : ""}${this.block.quoted ? " is-quoted" : ""}`;
    wrap.style.setProperty("--outer", String(this.block.outer));
    wrap.dataset.source = this.block.source;
    wrap.dataset.look = this.look;
  }

  private async show(wrap: HTMLElement, view: EditorView): Promise<void> {
    const { source, kind } = this.block;
    const drawer = DRAWERS[kind];
    const into = document.createElement("div");
    into.className = "wys-drawn-body";
    /** The text changed while this was being drawn. */
    const stale = (): boolean => wrap.dataset.source !== source || wrap.dataset.look !== this.look;
    const settle = (shown: HTMLElement): void => {
      if (stale()) return;
      wrap.replaceChildren(shown);
      view.requestMeasure({ key: wrap, read: () => { if (wrap.isConnected) heights.set(this.key, wrap.offsetHeight); } });
    };
    try {
      if (!drawer.ready()) await drawer.load();
      const drawing = drawer.draw(source, into);
      if (drawing) await drawing;
      settle(into);
    } catch (error) {
      if (stale()) return;
      const words = document.createElement("div");
      words.className = "wys-drawn-problem";
      words.textContent = drawer.problem(error);
      words.title = error instanceof Error ? error.message : String(error);
      const last = wrap.querySelector<HTMLElement>(":scope > .wys-drawn-body");
      const box = document.createElement("div");
      if (this.editing) {
        // Half-written: what was drawn last stays in view.
        const line = (error as { line?: unknown } | null)?.line;
        words.textContent = typeof line === "number" ? `Line ${line} isn't finished yet, or has a mistake in it.` : "Not finished yet, or there is a mistake in it.";
        if (last) { last.classList.add("is-old"); wrap.replaceChildren(words, last); } else wrap.replaceChildren(words);
        view.requestMeasure();
        return;
      }
      const text = document.createElement("pre");
      text.textContent = source;
      box.append(text, words);
      settle(box);
    }
  }
}

const focusChanged = StateEffect.define<boolean>();
const lookChanged = StateEffect.define<null>();
type Drawn = { blocks: DrawnBlock[]; focused: boolean; deco: DecorationSet };

/** The caret is in it, or something in it is selected (as when finding words). */
const isOpen = (state: EditorState, focused: boolean, block: DrawnBlock): boolean =>
  state.selection.ranges.some((r) => (focused || !r.empty) && r.head >= block.from && r.head <= block.to);

function build(state: EditorState, blocks: DrawnBlock[], focused: boolean): Drawn {
  const looks: Partial<Record<DrawnKind, string>> = {};
  for (const { kind } of blocks) looks[kind] ??= typeof document === "undefined" ? "" : DRAWERS[kind].look?.() ?? "";
  const deco = Decoration.set(blocks.map((b) => (isOpen(state, focused, b)
    ? Decoration.widget({ widget: new DrawnWidget(b, true, looks[b.kind]!), side: 1, block: true }).range(b.to)
    : Decoration.replace({ widget: new DrawnWidget(b, false, looks[b.kind]!), block: true }).range(b.from, b.to))));
  return { blocks, focused, deco };
}

export const drawnField = StateField.define<Drawn>({
  create: (state) => build(state, findDrawnBlocks(state), false),
  update: (value, tr) => {
    const focused = tr.effects.find((e) => e.is(focusChanged))?.value ?? value.focused;
    const read = tr.docChanged || syntaxTree(tr.state) !== syntaxTree(tr.startState);
    if (!read && !tr.selection && focused === value.focused && !tr.effects.some((e) => e.is(lookChanged))) return value;
    const blocks = read ? findDrawnBlocks(tr.state) : value.blocks;
    if (blocks.length === 0 && value.blocks.length === 0) return focused === value.focused ? value : { ...value, focused };
    return build(tr.state, blocks, focused);
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

/** The closed block that a move from one place to another meets first. */
function met(state: EditorState, head: number, target: number): DrawnBlock | null {
  const { blocks, focused } = state.field(drawnField);
  const closed = blocks.filter((b) => !isOpen(state, focused, b));
  return target > head
    ? closed.find((b) => b.from > head && b.from <= target) ?? null
    : closed.filter((b) => b.to < head && b.to >= target).pop() ?? null;
}

/** Up and down go into a drawing instead of past it. */
function vertical(view: EditorView, down: boolean): boolean {
  const sel = view.state.selection.main;
  if (!sel.empty || view.state.field(drawnField).blocks.length === 0) return false;
  const line = view.state.doc.lineAt(sel.head);
  let target = view.moveVertically(sel, down).head;
  // Nothing but a drawing that way: the caret would stay.
  if (target === sel.head || target === line.to || target === line.from) target = down ? Math.min(line.to + 1, view.state.doc.length) : Math.max(0, line.from - 1);
  const block = met(view.state, sel.head, target);
  if (!block) return false;
  view.dispatch({ selection: { anchor: down ? block.first : block.last }, scrollIntoView: true, userEvent: "select" });
  return true;
}

/** Deleting towards a drawing opens it first: taking the line break away would
 * break it without a word. */
function deleting(view: EditorView, forward: boolean): boolean {
  const sel = view.state.selection.main;
  if (!sel.empty) return false;
  const line = view.state.doc.lineAt(sel.head);
  if (sel.head !== (forward ? line.to : line.from)) return false;
  const block = met(view.state, sel.head, forward ? sel.head + 1 : sel.head - 1);
  if (!block) return false;
  view.dispatch({ selection: { anchor: forward ? block.from : block.to }, scrollIntoView: true, userEvent: "select" });
  return true;
}

/** Light to dark, or another accent: what is drawn in the old colours is drawn again. */
const watchLook = ViewPlugin.fromClass(class {
  private readonly watch: MutationObserver;
  constructor(view: EditorView) {
    this.watch = new MutationObserver(() => { if (view.state.field(drawnField).blocks.length > 0) view.dispatch({ effects: lookChanged.of(null) }); });
    this.watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent", "style"] });
  }
  destroy(): void { this.watch.disconnect(); }
});

export function drawnBlocks(): Extension {
  return [
    drawnField,
    watchLook,
    EditorView.focusChangeEffect.of((_state, focusing) => focusChanged.of(focusing)),
    Prec.high(keymap.of([
      { key: "ArrowDown", run: (view) => vertical(view, true) },
      { key: "ArrowUp", run: (view) => vertical(view, false) },
      { key: "Backspace", run: (view) => deleting(view, false) },
      { key: "Delete", run: (view) => deleting(view, true) },
    ])),
  ];
}
