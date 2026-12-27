import { iconMarkup } from "@takenotes/ui/dom";
import { EditorSelection, StateEffect, StateField, type EditorState, type Extension, type Range } from "@codemirror/state";
import { RangeSetBuilder } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { classifyAttachment } from "@takenotes/core/attachments/import";
import { embedsOnLine, type EmbedRef, type PictureFile } from "@takenotes/core/attachments/pictures";
import { parseEmbedFragment, parseEmbedSize } from "@takenotes/core/links/embed-params";
import { PICTURE_PROBLEMS, type PictureProblem, type Pictures } from "./pictures";

/**
 * Single-surface Markdown WYSIWYG (ADR-0015): the user types into
 * rendered-looking text while the document stays plain Markdown. The
 * user never sees Markdown syntax: structural marks are hidden or
 * replaced by rendered widgets, and formatting flows through shortcuts
 * + the selection bubble (`format.ts`), which write marks behind the
 * scenes.
 *
 * Hidden or replaced (user sees rendered output, never the syntax):
 * `#` heading marks, `*`/`**`/`~~`/inline-`` ` `` marks, `>` quote marks,
 * link/image brackets + URLs (label stays), list markers (`-`/`*`/`+`
 * become bullets, `1.` becomes a computed number, task `- [ ]` becomes
 * a checkbox), table `|` pipes (divider widgets) + delimiter rows,
 * callout `[!type]` openers (type chip), `%%comments%%`, footnote
 * `[^id]` refs (superscript) + definition prefixes, setext underlines
 * (`HeaderMark`), thematic breaks (rule styling).
 *
 * Always visible and editable as code: fenced code fences (``` / ~~~)
 * and code block content. Code spans hide only their backticks.
 *
 * Every widget dispatches a CodeMirror transaction — never a direct
 * filesystem write — so undo/redo, selection mapping, dirty, and
 * autosave stay intact. Full-fidelity static HTML (`renderMarkdown`)
 * is for preview/export contexts only, never a second editing mode.
 */

const HIDDEN_MARKS = new Set([
  "EmphasisMark",
  "StrikethroughMark",
  "SuperscriptMark",
  "SubscriptMark",
  "CodeMark",
  "LinkMark",
  "URL",
  "HeaderMark",
  "QuoteMark",
]);

const HEADING_LINE_CLASS: Record<string, string> = {
  ATXHeading1: "wys-h1",
  ATXHeading2: "wys-h2",
  ATXHeading3: "wys-h3",
  ATXHeading4: "wys-h4",
  ATXHeading5: "wys-h5",
  ATXHeading6: "wys-h6",
};

export type HiddenRange = { from: number; to: number };
export type LineClass = { line: number; cls: string };
export type TaskRange = { markerFrom: number; markerTo: number; checked: boolean; lineNo: number };
/** List marker replaced by a rendered bullet/number (task lines hide it). */
export type BulletRange = { from: number; to: number; ordered: boolean; number: number; depth: number };
/** Single table `|` rendered as a cell divider widget. */
export type PipeRange = { from: number; to: number };
/** Callout `!type` text replaced by a type chip (`[`/`]` already hide). */
export type CalloutRange = { from: number; to: number; type: string };
/** Footnote `[^id]` reference replaced by a superscript widget. */
export type FootnoteRefRange = { from: number; to: number; id: string };
/** Note embed `![[target]]` replaced by a target label (`![[`/`]]` hidden). */
export type EmbedRange = { from: number; to: number; target: string };

/** `@due(…)` / `@scheduled(…)` / `@priority(…)` on a task line, shown as a chip. */
export type ChipRange = { from: number; to: number; kind: "due" | "scheduled" | "priority"; label: string };
/** `[[Note]]` / `[[Note|alias]]`: visible text styled as a link (amber when the note is missing). */
export type WikilinkRange = { from: number; to: number; target: string; missing: boolean };

export type WysiwygRanges = {
  hide: HiddenRange[];
  lineClasses: LineClass[];
  tasks: TaskRange[];
  bullets: BulletRange[];
  pipes: PipeRange[];
  callouts: CalloutRange[];
  footnoteRefs: FootnoteRefRange[];
  embeds: EmbedRange[];
  chips: ChipRange[];
  wikilinks: WikilinkRange[];
  /** 1-based source lines carrying an image/media reference. */
  mediaLines: Set<number>;
};

export type WysiwygCollectOptions = {
  /** `false` renders plain source (the `editor.livePreview` kill-switch). */
  livePreview?: boolean;
  /** 1-based lines the selection touches: their marks stay raw (cursor-line reveal). */
  activeLines?: ReadonlySet<number>;
  /** Whether `[[target]]` resolves to a note; unresolved links render amber. */
  linkExists?: (target: string) => boolean;
};

export const EMPTY_WYSIWYG_RANGES: WysiwygRanges = {
  hide: [],
  lineClasses: [],
  tasks: [],
  bullets: [],
  pipes: [],
  callouts: [],
  footnoteRefs: [],
  embeds: [],
  chips: [],
  wikilinks: [],
  mediaLines: new Set<number>(),
};

/** 1-based lines touched by any selection range (cursor-line reveal input). */
export function selectionActiveLines(state: EditorState): Set<number> {
  const out = new Set<number>();
  for (const r of state.selection.ranges) {
    const first = state.doc.lineAt(r.from).number;
    const last = state.doc.lineAt(r.to).number;
    for (let l = first; l <= last; l++) out.add(l);
  }
  return out;
}

/** Clipboard text for the current selection: raw markdown source, never the
 * rendered widget text. Multi-range selections join with the doc line break. */
export function rawCopyText(state: EditorState): string {
  const parts: string[] = [];
  for (const r of state.selection.ranges) {
    if (!r.empty) parts.push(state.sliceDoc(r.from, r.to));
  }
  return parts.join(state.lineBreak);
}

/** Task bullets stay visible; only the `[ ]` marker becomes a widget. */
const TASK_LINE = /^(\s*(?:[-*+] |\d+[.)] )\[)([^\]])(\])/;

/** `> [!type]` callout opener (case-insensitive, `+`/`-` fold optional). */
const CALLOUT_OPEN = /^\s*>\s*\[!([A-Za-z0-9_-]+)\]/;

/** Media extensions rendered with an in-editor preview chip (see below). */
const MEDIA_EXT = /\.(mp3|wav|ogg|oga|m4a|flac|aac|opus|mp4|webm|mov|mkv|ogv|m4v|pdf|png|jpe?g|gif|webp|svg|bmp|avif)(?:[?#]|$)/i;

/** Footnote reference `[^id]` (not a definition) and definition prefix. */
const FOOTNOTE_REF = /\[\^([^\]]+)\]/g;
/** Note embed `![[inner]]` (whole-range replacement shows target). */
const EMBED_WIKILINK = /!\[\[([^\]\n]+)\]\]/g;
/** `[[target]]`, `[[target|alias]]`, `[[target#heading]]` (not embeds). */
const WIKILINK = /\[\[([^\]\n|]+)(?:\|([^\]\n]*))?\]\]/g;
const FOOTNOTE_DEF_PREFIX = /^(\s*)\[\^([^\]]+)\]:/;
/** `%%comment%%` — hidden entirely (only complete pairs; unclosed stays). */
const COMMENT_PAIR = /%%[\s\S]*?%%/g;
/** Callout type chip `!type` inside `[!type]`. */
const CALLOUT_CHIP = /\[!([A-Za-z0-9_-]+)\]/;
/** Bullet glyphs cycle with nesting depth. */
const BULLETS = ["\u2022", "\u25E6", "\u25AA"];

const inRanges = (ranges: { from: number; to: number }[], from: number, to: number): boolean =>
  ranges.some((r) => from >= r.from && to <= r.to);

/** Nodes whose text is literal: task syntax inside them stays text. */
const LITERAL_NODES = new Set([
  "InlineCode",
  "FencedCode",
  "CodeBlock",
  "HTMLBlock",
  "Comment",
  "ATXHeading1",
  "ATXHeading2",
  "ATXHeading3",
  "ATXHeading4",
  "ATXHeading5",
  "ATXHeading6",
  "SetextHeading",
]);

/** Pure task-marker toggle over one source line. Returns the edit to apply. */
export function toggleTaskMarkInText(lineText: string): { from: number; to: number; insert: string } | null {
  const m = /^(\s*(?:[-*+] |\d+[.)] )\[)([^\]])(\])/.exec(lineText);
  if (!m) return null;
  const start = m[1]!.length;
  return { from: start, to: start + 1, insert: m[2] === " " ? "x" : " " };
}

/** View-level task toggle by 1-based source line number. */
export function toggleTaskMarkerLine(view: EditorView, lineNo: number): boolean {
  if (lineNo < 1 || lineNo > view.state.doc.lines) return false;
  const line = view.state.doc.line(lineNo);
  const edit = toggleTaskMarkInText(line.text);
  if (!edit) return false;
  view.dispatch({
    changes: { from: line.from + edit.from, to: line.from + edit.to, insert: edit.insert },
    userEvent: "input.checkbox",
  });
  return true;
}

class TaskWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly lineNo: number,
  ) {
    super();
  }
  eq(other: TaskWidget): boolean {
    return other.checked === this.checked && other.lineNo === this.lineNo;
  }
  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.checked;
    box.className = "wys-task";
    box.setAttribute("aria-label", "Toggle task");
    box.addEventListener("change", () => {
      toggleTaskMarkerLine(view, this.lineNo);
    });
    return box;
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TASK_TOKEN = /\s*@(due|scheduled|priority)\(([^)\n]*)\)/g;

function prettyDate(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(value.trim());
  if (!m) return null;
  const month = MONTHS[Number(m[2]) - 1];
  if (!month) return null;
  return `${month} ${Number(m[3])}${m[4] ? `, ${m[4]}` : ""}`;
}

/** Plain-words chip text for a task token, or null when the value is not usable (token stays visible as text). */
export function chipLabel(kind: ChipRange["kind"], value: string): string | null {
  if (kind === "priority") {
    const v = value.trim().toLowerCase();
    return ["high", "medium", "low"].includes(v) ? `${v[0]!.toUpperCase()}${v.slice(1)} priority` : null;
  }
  const d = prettyDate(value);
  if (!d) return null;
  return kind === "due" ? `Due ${d}` : `Planned ${d}`;
}

/** Pure range collection over `[from, to)`. Structural Markdown syntax
 * is hidden or widget-replaced so the user only ever sees the rendered
 * document; the source stays authoritative underneath. Line-regex passes
 * (tasks, callouts, footnotes, comments, media) are parser-independent
 * so half-typed Markdown while typing never breaks them.
 *
 * Live preview: lines in `opts.activeLines` keep their raw source (cursor-
 * line reveal) — every hide/replace range touching them is dropped, so the
 * cursor can never sit inside hidden text. `livePreview: false` returns
 * empty ranges (plain source). Line classes and additive media previews
 * never hide source, so they apply on all lines. */
export function collectWysiwygRanges(state: EditorState, from: number, to: number, opts?: WysiwygCollectOptions): WysiwygRanges {
  if (opts?.livePreview === false) {
    return { hide: [], lineClasses: [], tasks: [], bullets: [], pipes: [], callouts: [], footnoteRefs: [], embeds: [], chips: [], wikilinks: [], mediaLines: new Set<number>() };
  }
  const active = opts?.activeLines;
  const touchesActive = (rfrom: number, rto: number): boolean => {
    if (!active || active.size === 0) return false;
    const first = state.doc.lineAt(Math.max(0, Math.min(rfrom, state.doc.length))).number;
    const last = rfrom >= rto
      ? first
      : state.doc.lineAt(Math.max(0, Math.min(rto - 1, state.doc.length))).number;
    for (let l = first; l <= last; l++) if (active.has(l)) return true;
    return false;
  };
  const hideCandidates: HiddenRange[] = [];
  const lineClasses: LineClass[] = [];
  const tasks: TaskRange[] = [];
  const bullets: BulletRange[] = [];
  const pipes: PipeRange[] = [];
  const callouts: CalloutRange[] = [];
  const footnoteRefs: FootnoteRefRange[] = [];
  const embeds: EmbedRange[] = [];
  const chips: ChipRange[] = [];
  const wikilinks: WikilinkRange[] = [];
  const tree = ensureSyntaxTree(state, to, 200) ?? syntaxTree(state);
  const lineOf = (pos: number): number => state.doc.lineAt(Math.max(0, Math.min(pos, state.doc.length))).number;
  const literal: { from: number; to: number }[] = [];
  const fenced: { from: number; to: number }[] = [];
  const inFenced = (pos: number): boolean => fenced.some((r) => pos >= r.from && pos < r.to);
  const listMarks: { from: number; to: number; text: string }[] = [];
  /** ListMark start → rendered item number (ordered lists). */
  const orderedNumbers = new Map<number, number>();
  tree.iterate({
    from,
    to,
    enter: (ref) => {
      if (ref.from >= ref.to) return;
      // Literal ranges gate regex-based hiding; fenced ranges gate
      // CodeMark hiding so ``` fences stay visibly editable as code.
      if (ref.name === "FencedCode") fenced.push({ from: ref.from, to: ref.to });
      if (LITERAL_NODES.has(ref.name)) literal.push({ from: ref.from, to: ref.to });
      const headingCls = HEADING_LINE_CLASS[ref.name];
      if (headingCls) {
        lineClasses.push({ line: lineOf(ref.from), cls: headingCls });
        return;
      }
      if (ref.name === "Blockquote") {
        lineClasses.push({ line: lineOf(ref.from), cls: "wys-quote" });
        return;
      }
      // Ordered lists: number items among direct ListItem siblings so
      // `1. 1. 1.` sources still render 1. 2. 3. Start parses from the
      // first marker (`3.` starts at 3); nested lists recurse naturally.
      if (ref.name === "OrderedList") {
        const items = ref.node.getChildren("ListItem");
        const firstMark = items[0]?.getChildren("ListMark")[0];
        const start = firstMark ? Number(/^\d+/.exec(state.sliceDoc(firstMark.from, firstMark.to))?.[0] ?? 1) : 1;
        items.forEach((item, i) => {
          const mark = item.getChildren("ListMark")[0];
          if (mark) orderedNumbers.set(mark.from, start + i);
        });
        return;
      }
      // List markers render as bullets/numbers below (task lines hide
      // theirs — the checkbox is the marker). Collected here, resolved
      // against task lines in the line pass.
      if (ref.name === "ListMark") {
        listMarks.push({ from: ref.from, to: ref.to, text: state.sliceDoc(ref.from, ref.to) });
        return;
      }
      // Tables: header/row lines earn structure classes; every `|` pipe
      // becomes a divider widget and delimiter-row dashes/colons hide,
      // so the user sees structured cells, never raw table syntax.
      if (ref.name === "TableHeader") {
        lineClasses.push({ line: lineOf(ref.from), cls: "wys-table-head" });
        return;
      }
      if (ref.name === "TableRow") {
        lineClasses.push({ line: lineOf(ref.from), cls: "wys-table-row" });
        return;
      }
      if (ref.name === "TableDelimiter") {
        const text = state.sliceDoc(ref.from, ref.to);
        for (let i = 0; i < text.length; i++) {
          const ch = text[i]!;
          if (ch === "|") pipes.push({ from: ref.from + i, to: ref.from + i + 1 });
          else if (ch !== "\n") hideCandidates.push({ from: ref.from + i, to: ref.from + i + 1 });
        }
        if (ref.node.parent?.name === "Table") {
          lineClasses.push({ line: lineOf(ref.from), cls: "wys-table-delim" });
        }
        return;
      }
      // Fenced blocks: one class for the whole span; fences stay visible.
      if (ref.name === "FencedCode" || ref.name === "CodeBlock") {
        const first = lineOf(ref.from);
        const last = lineOf(Math.max(ref.from, ref.to - 1));
        for (let n = first; n <= last; n++) lineClasses.push({ line: n, cls: "wys-codeblock" });
        return;
      }
      if (ref.name === "HorizontalRule") {
        // The rule line hides its `---`/`***` text; the line class draws
        // the visible rule, so the user sees a divider, never syntax.
        lineClasses.push({ line: lineOf(ref.from), cls: "wys-hr" });
        hideCandidates.push({ from: ref.from, to: ref.to });
        return;
      }
      // Images/media: the markdown line earns a class; the label shows
      // (bracket marks + URL hide like links) and the picture renders as
      // an additive block widget beside the line — source never replaced.
      if (ref.name === "Image") {
        lineClasses.push({ line: lineOf(ref.from), cls: "wys-media" });
      }
      if (!HIDDEN_MARKS.has(ref.name)) return;
      // Fence backticks/tilde rows are structural code syntax: keep them.
      if (ref.name === "CodeMark" && inFenced(ref.from)) return;
      // A bare/GFM-autolinked URL is itself the visible text — hide a URL
      // only when its link also carries bracket marks to hide.
      // ("URL" is in HIDDEN_MARKS so this branch is reachable; the guard
      // below keeps bare URLs visible.)
      if (ref.name === "URL") {
        const parent = ref.node.parent;
        if (!parent || (parent.name !== "Link" && parent.name !== "Image")) return;
        if (parent.getChildren("LinkMark").length === 0) return;
      }
      // An address that is being typed stays in view until the caret leaves it.
      if (ref.name === "URL" || ref.name === "LinkMark") {
        const link = ref.node.parent;
        const open = link?.getChildren("LinkMark").find((m) => state.sliceDoc(m.from, m.to) === "(");
        if (link && open && state.selection.ranges.some((r) => r.head > open.from && r.head < link.to)) return;
      }
      // `# ` and `> ` hide with their trailing space so text starts flush.
      const trail = (ref.name === "HeaderMark" || ref.name === "QuoteMark") && state.sliceDoc(ref.to, ref.to + 1) === " " ? 1 : 0;
      hideCandidates.push({ from: ref.from, to: ref.to + trail });
    },
  });
  const firstLine = lineOf(from);
  const lastLine = lineOf(Math.max(from, to - 1));
  const mediaLines = new Set<number>();
  const taskLines = new Set<number>();
  // Definition prefixes and footnote bodies hide as whole ranges
  // (comments below join them). Overlaps resolve in the sweep at the
  // end: CodeMirror forbids overlapping replaces, so every range must
  // be disjoint before it leaves this function.
  const ownedHides: HiddenRange[] = [];
  for (let lineNo = firstLine; lineNo <= lastLine; lineNo++) {
    if (lineNo < 1 || lineNo > state.doc.lines) continue;
    const line = state.doc.line(lineNo);
    const lineInCode = line.from >= 0 && fenced.some((r) => line.from >= r.from && line.to <= r.to);
    // Tasks (any non-space = done). The `[ ]` marker becomes a checkbox
    // widget; the line's list marker hides with it.
    const m = TASK_LINE.exec(line.text);
    if (m) {
      const markerFrom = line.from + m[1]!.length;
      const markerTo = markerFrom + 1;
      if (!inRanges(literal, markerFrom, markerTo)) {
        tasks.push({ markerFrom, markerTo, checked: m[2] !== " ", lineNo });
        taskLines.add(lineNo);
        // The checkbox widget stands alone: its brackets hide.
        hideCandidates.push({ from: markerFrom - 1, to: markerFrom }, { from: markerTo, to: markerTo + 1 });
        if (m[2] !== " ") lineClasses.push({ line: lineNo, cls: "wys-task-done" });
        TASK_TOKEN.lastIndex = markerTo + 1 - line.from;
        let tk: RegExpExecArray | null;
        while ((tk = TASK_TOKEN.exec(line.text)) !== null) {
          const kind = tk[1] as ChipRange["kind"];
          const label = chipLabel(kind, tk[2]!);
          if (label) chips.push({ from: line.from + tk.index, to: line.from + tk.index + tk[0].length, kind, label });
        }
      }
    }
    // Callout opener tags its line; the `!type` text becomes a type chip
    // (the `[`/`]` brackets already hide as link marks).
    const callout = CALLOUT_OPEN.exec(line.text);
    if (callout && line.text.trimStart().startsWith(">") && !lineInCode) {
      lineClasses.push({ line: lineNo, cls: "wys-callout" });
      lineClasses.push({ line: lineNo, cls: `wys-callout-${callout[1]!.toLowerCase()}` });
      const chip = CALLOUT_CHIP.exec(line.text);
      if (chip?.index !== undefined) {
        const chipFrom = line.from + chip.index + 1;
        const chipTo = chipFrom + chip[1]!.length + 1;
        callouts.push({ from: chipFrom, to: chipTo, type: chip[1]!.toLowerCase() });
      }
    }
    // Footnote definitions hide their `[^id]:` prefix; the body stays
    // editable text.
    const def = FOOTNOTE_DEF_PREFIX.exec(line.text);
    if (def && !inRanges(literal, line.from, line.to)) {
      const preLen = def[1]!.length;
      const prefixFrom = line.from + preLen;
      const prefixTo = prefixFrom + def[0].length - preLen;
      ownedHides.push({ from: prefixFrom, to: prefixTo });
      lineClasses.push({ line: lineNo, cls: "wys-footnote-def" });
    } else if (!lineInCode) {
      // Footnote references become superscript widgets showing the id.
      FOOTNOTE_REF.lastIndex = 0;
      let ref: RegExpExecArray | null;
      while ((ref = FOOTNOTE_REF.exec(line.text)) !== null) {
        const refFrom = line.from + ref.index;
        const refTo = refFrom + ref[0].length;
        if (inRanges(literal, refFrom, refTo)) continue;
        footnoteRefs.push({ from: refFrom, to: refTo, id: ref[1]! });
      }
    }
    // Note embeds `![[target]]` show the target label (`![[`/`]]` hidden
    // via the whole-range replacement below). Skip code/literal spans.
    if (!lineInCode) {
      EMBED_WIKILINK.lastIndex = 0;
      let em: RegExpExecArray | null;
      while ((em = EMBED_WIKILINK.exec(line.text)) !== null) {
        const emFrom = line.from + em.index;
        const emTo = emFrom + em[0].length;
        if (inRanges(literal, emFrom, emTo)) continue;
        // Still being typed: the closing brackets are already there, and
        // drawing it now would push the caret out of the name.
        if (state.selection.ranges.some((r) => r.head > emFrom && r.head < emTo)) continue;
        const inner = em[1] ?? "";
        const target = inner.split("|")[0]!.split("#")[0]!.trim() || inner.trim();
        if (!target) continue;
        // A picture with words of its own shows those, as its caption.
        const words = classifyAttachment(target) === "image" ? embedsOnLine(em[0])[0]?.alt : "";
        embeds.push({ from: emFrom, to: emTo, target: words || target });
      }
    }
    // Note links: brackets (and the target before `|`) hide; the visible
    // text is styled as a link, amber when no such note exists.
    if (!lineInCode) {
      WIKILINK.lastIndex = 0;
      let wl: RegExpExecArray | null;
      while ((wl = WIKILINK.exec(line.text)) !== null) {
        if (wl.index > 0 && line.text[wl.index - 1] === "!") continue;
        const wFrom = line.from + wl.index;
        const wTo = wFrom + wl[0].length;
        if (inRanges(literal, wFrom, wTo)) continue;
        const target = wl[1]!.split("#")[0]!.trim();
        const alias = wl[2];
        const visFrom = alias === undefined ? wFrom + 2 : wFrom + 2 + wl[1]!.length + 1;
        ownedHides.push({ from: wFrom, to: visFrom }, { from: wTo - 2, to: wTo });
        wikilinks.push({ from: visFrom, to: wTo - 2, target, missing: opts?.linkExists ? !opts.linkExists(target) : false });
      }
    }
    // Media/embed source lines earn a preview block below the source.
    if (!lineInCode) {
      const media = mediaOnLine(line.text).filter((r) => !insideCode(tree, line.from + r.from));
      if (media.length > 0) {
        mediaLines.add(lineNo);
        if (standsAlone(line.text, media)) lineClasses.push({ line: lineNo, cls: "wys-caption" });
      }
    }
  }
  // `%%comments%%` hide entirely (complete pairs only — unclosed stays
  // visible while typing). Comment bodies are plain text to the parser,
  // so inner mark-hides resolve against them in the sweep below.
  COMMENT_PAIR.lastIndex = 0;
  const viewportText = state.sliceDoc(from, to);
  let comment: RegExpExecArray | null;
  while ((comment = COMMENT_PAIR.exec(viewportText)) !== null) {
    const cFrom = from + comment.index;
    const cTo = cFrom + comment[0].length;
    if (inRanges(literal, cFrom, cTo)) continue;
    ownedHides.push({ from: cFrom, to: cTo });
  }
  // Resolve list markers: task lines hide theirs, others render.
  for (const mark of listMarks) {
    const lineNo = lineOf(mark.from);
    if (taskLines.has(lineNo)) {
      hideCandidates.push({ from: mark.from, to: mark.to + 1 });
      continue;
    }
    const ordered = /^\d+[.)]$/.test(mark.text);
    const line = state.doc.line(lineNo);
    const indent = /^\s*/.exec(line.text)?.[0].replace(/\t/g, "    ").length ?? 0;
    bullets.push({
      from: mark.from,
      to: mark.to,
      ordered,
      number: ordered ? (orderedNumbers.get(mark.from) ?? Number(/^\d+/.exec(mark.text)?.[0] ?? 1)) : 0,
      depth: Math.floor(indent / 2),
    });
  }
  // Overlap sweep: every replace range leaving this function is disjoint
  // (CodeMirror throws on overlapping replaces — e.g. a LinkMark hide
  // partially covering a footnote-ref widget inside an image label).
  // Priority: whole-range hides win, then widgets by rank (tasks first),
  // then mark-hides. Hides share one decoration, so overlapping pairs
  // merge. Active lines reveal everything, including task checkboxes.
  type Ranked = { from: number; to: number; rank: number };
  const sweepSpans = <T extends Ranked>(spans: T[]): T[] => {
    const sorted = spans.slice().sort((a, b) => a.from - b.from || a.rank - b.rank);
    const kept: T[] = [];
    for (const cur of sorted) {
      const last = kept[kept.length - 1];
      if (!last || cur.from >= last.to) kept.push(cur);
      else if (cur.rank < last.rank) kept[kept.length - 1] = cur;
    }
    return kept;
  };
  const mergeSpans = (spans: { from: number; to: number }[]): HiddenRange[] => {
    const sorted = spans.slice().sort((a, b) => a.from - b.from || a.to - b.to);
    const out: HiddenRange[] = [];
    for (const s of sorted) {
      const last = out[out.length - 1];
      if (last && s.from <= last.to) last.to = Math.max(last.to, s.to);
      else out.push({ from: s.from, to: s.to });
    }
    return out;
  };
  const blocked = (rfrom: number, rto: number): boolean =>
    ownedHides.some((o) => rfrom < o.to && rto > o.from) || touchesActive(rfrom, rto);
  type WidgetKey = { kind: "task" | "fnref" | "callout" | "bullet" | "pipe" | "embed" | "chip"; index: number };
  const rankedWidgets: (Ranked & WidgetKey)[] = [
    ...tasks.map((t, index) => ({ from: t.markerFrom, to: t.markerTo, rank: 0, kind: "task" as const, index })),
    ...chips.map((c, index) => ({ from: c.from, to: c.to, rank: 0, kind: "chip" as const, index })),
    ...footnoteRefs.map((f, index) => ({ from: f.from, to: f.to, rank: 1, kind: "fnref" as const, index })),
    ...embeds.map((e, index) => ({ from: e.from, to: e.to, rank: 1, kind: "embed" as const, index })),
    ...callouts.map((c, index) => ({ from: c.from, to: c.to, rank: 2, kind: "callout" as const, index })),
    ...bullets.map((b, index) => ({ from: b.from, to: b.to, rank: 3, kind: "bullet" as const, index })),
    ...pipes.map((p, index) => ({ from: p.from, to: p.to, rank: 4, kind: "pipe" as const, index })),
  ].filter((w) => !blocked(w.from, w.to));
  const keptWidgets = sweepSpans(rankedWidgets);
  const kept = (kind: WidgetKey["kind"], index: number): boolean =>
    keptWidgets.some((w) => w.kind === kind && w.index === index);
  const hide = mergeSpans([
    ...ownedHides.filter((h) => !touchesActive(h.from, h.to)),
    ...hideCandidates.filter(
      (h) => !touchesActive(h.from, h.to) && !keptWidgets.some((w) => h.from < w.to && h.to > w.from),
    ),
  ]);
  return {
    hide,
    lineClasses,
    tasks: tasks.filter((_, i) => kept("task", i)),
    bullets: bullets.filter((_, i) => kept("bullet", i)),
    pipes: pipes.filter((_, i) => kept("pipe", i)),
    callouts: callouts.filter((_, i) => kept("callout", i)),
    footnoteRefs: footnoteRefs.filter((_, i) => kept("fnref", i)),
    embeds: embeds.filter((_, i) => kept("embed", i)),
    chips: chips.filter((_, i) => kept("chip", i)),
    wikilinks: wikilinks.filter((w) => !touchesActive(w.from, w.to)),
    mediaLines,
  };
}

/** The pictures and other media files one line shows. */
function mediaOnLine(lineText: string): EmbedRef[] {
  return embedsOnLine(lineText).filter((r) => MEDIA_EXT.test(r.target));
}

/** `code` that happens to look like a picture stays code. */
function insideCode(tree: ReturnType<typeof syntaxTree>, pos: number): boolean {
  for (let node: SyntaxNode | null = tree.resolveInner(pos, 1); node; node = node.parent) {
    if (node.name === "InlineCode" || node.name === "CodeBlock" || node.name === "FencedCode") return true;
  }
  return false;
}

/** Media source on one source line, if it carries an image/media ref. */
export function mediaSrcOnLine(lineText: string): string | null {
  return mediaOnLine(lineText)[0]?.target ?? null;
}

/** Nothing on the line but pictures: its text is then the caption. */
function standsAlone(lineText: string, media: EmbedRef[]): boolean {
  let rest = lineText;
  for (const r of media.slice().reverse()) {
    if (classifyAttachment(r.target.replace(/[?#].*$/, "")) !== "image") return false;
    rest = rest.slice(0, r.from) + rest.slice(r.to);
  }
  return rest.trim() === "";
}

/** `![[target|alias]]` target + alias slots on one source line (either may
 * be absent — markdown `![alt](src)` images carry no display params). */
const WIKILINK_EMBED_PARTS = /!\[\[([^\]\n|#]+)(?:#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/;

/** Display dimensions for an embed line (`|100x145` alias slot and/or
 * `#height=` fragment; fragment height wins a conflict). Null when the
 * line carries no params — the preview renders at natural size. Computed
 * at widget-creation time from live doc text, so no range-shape change. */
export function mediaDimsOnLine(lineText: string): { width?: number; height?: number } | null {
  const m = WIKILINK_EMBED_PARTS.exec(lineText);
  if (!m) return null;
  const size = parseEmbedSize(m[2]);
  const frag = /#([^\]\n|]*)/.exec(m[0]);
  const fragHeight = parseEmbedFragment(frag?.[1])?.height;
  // Fragment height wins a conflict; width comes from the alias slot only.
  const width = size?.width;
  const height = fragHeight ?? size?.height;
  if (width === undefined && height === undefined) return null;
  return { ...(width === undefined ? {} : { width }), ...(height === undefined ? {} : { height }) };
}

const hideDeco = Decoration.replace({});

/** Task detail chip (due, planned, priority). Replaces the raw token; the
 * token reappears only in the file. Not editable inline. */
class ChipWidget extends WidgetType {
  constructor(readonly kind: ChipRange["kind"], readonly label: string) { super(); }
  eq(o: ChipWidget): boolean { return o.kind === this.kind && o.label === this.label; }
  toDOM(): HTMLElement {
    const el = document.createElement("span");
    el.className = `wys-chip wys-chip-${this.kind}${this.kind === "priority" && /^High/.test(this.label) ? " wys-chip-high" : ""}`;
    el.textContent = this.label;
    return el;
  }
  ignoreEvent(): boolean { return false; }
}

/** Click-to-edit: a plain click on a rendered widget puts the caret at the
 * matching source position instead of landing adjacent to it. Modifier
 * clicks pass through (Ctrl/Cmd+click on wikilinks opens the note via the
 * pane-level handler). Checkbox widgets are excluded — they toggle. */
function clickToEdit(el: HTMLElement, view: EditorView, pos: number): void {
  el.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    // preventDefault tells CodeMirror to skip its own cursor placement;
    // the event still bubbles to pane-level handlers (hover-clear, etc.).
    e.preventDefault();
    view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    view.focus();
  });
}

/** Rendered list marker: bullet (depth-cycled) or computed item number.
 * Replaces the source marker so the user sees a list, never `-`/`1.`.
 * Deleting it removes the source marker — the line becomes a paragraph,
 * which is the natural rich-text behavior. */
class ListMarkerWidget extends WidgetType {
  constructor(
    readonly ordered: boolean,
    readonly number: number,
    readonly depth: number,
    /** Source offset of the replaced marker (click-to-edit target). */
    readonly pos: number,
  ) {
    super();
  }
  eq(other: ListMarkerWidget): boolean {
    return other.ordered === this.ordered && other.number === this.number && other.depth === this.depth && other.pos === this.pos;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement("span");
    if (this.ordered) {
      el.className = "wys-olist-num";
      el.textContent = `${this.number}.`;
    } else {
      el.className = "wys-bullet";
      el.textContent = BULLETS[this.depth % BULLETS.length]!;
    }
    clickToEdit(el, view, this.pos);
    return el;
  }
}

/** Table cell divider: replaces one source `|` so the user sees cell
 * structure, never pipes. Cell text stays fully editable around it. */
class PipeWidget extends WidgetType {
  constructor(readonly pos: number) {
    super();
  }
  eq(other: PipeWidget): boolean {
    return other.pos === this.pos;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement("span");
    el.className = "wys-pipe";
    clickToEdit(el, view, this.pos);
    return el;
  }
}

/** Callout type chip: replaces `!type` (brackets already hide) with a
 * labeled pill. Deleting it drops the type — the block stays a quote. */
class CalloutChipWidget extends WidgetType {
  constructor(
    readonly type: string,
    readonly pos: number,
  ) {
    super();
  }
  eq(other: CalloutChipWidget): boolean {
    return other.type === this.type && other.pos === this.pos;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement("span");
    el.className = "wys-callout-chip";
    el.textContent = this.type;
    el.setAttribute("aria-label", `Callout: ${this.type}`);
    clickToEdit(el, view, this.pos);
    return el;
  }
}

/** Footnote reference: replaces `[^id]` with a superscript id label.
 * Deleting it removes the reference from the source. */
class FootnoteRefWidget extends WidgetType {
  constructor(
    readonly id: string,
    readonly pos: number,
  ) {
    super();
  }
  eq(other: FootnoteRefWidget): boolean {
    return other.id === this.id && other.pos === this.pos;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement("sup");
    el.className = "wys-fnref";
    el.textContent = this.id;
    el.setAttribute("aria-label", `Footnote ${this.id}`);
    clickToEdit(el, view, this.pos);
    return el;
  }
}

/** Note embed: replaces `![[target]]` with a target label.
 * Deleting it removes the embed from the source. */
class EmbedWidget extends WidgetType {
  constructor(
    readonly target: string,
    readonly pos: number,
  ) {
    super();
  }
  eq(other: EmbedWidget): boolean {
    return other.target === this.target && other.pos === this.pos;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement("span");
    el.className = "wys-embed";
    el.textContent = this.target;
    el.setAttribute("aria-label", `Embed ${this.target}`);
    clickToEdit(el, view, this.pos);
    return el;
  }
}

/** Apply embed display dims (`|100x145`, `#height=`) as element size.
 * Images and video honor both; audio/PDF previews ignore them. */
function applyDims(el: HTMLElement, dims: { width?: number; height?: number } | undefined): void {
  if (!dims) return;
  if (dims.width !== undefined) el.style.width = `${dims.width}px`;
  if (dims.height !== undefined) el.style.height = `${dims.height}px`;
}

/** Stands in for a file the page doesn't show, with the reason when there is one. */
function fileLabel(icon: "image" | "file", src: string, text = src.split("/").pop() || src): HTMLElement {
  const label = document.createElement("span");
  label.className = "wys-file-label";
  label.innerHTML = iconMarkup(icon);
  label.append(text);
  label.title = src;
  return label;
}

/** Sound, video and PDF files: the page names them and doesn't open them. */
class FileWidget extends WidgetType {
  constructor(readonly src: string) { super(); }
  eq(other: FileWidget): boolean { return other.src === this.src; }
  toDOM(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "wys-media-preview";
    wrap.appendChild(fileLabel("file", this.src));
    return wrap;
  }
}

/** Why a picture isn't on the page. */
class PictureProblemWidget extends WidgetType {
  constructor(readonly src: string, readonly problem: PictureProblem) { super(); }
  eq(other: PictureProblemWidget): boolean { return other.src === this.src && other.problem === this.problem; }
  toDOM(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "wys-media-preview";
    wrap.appendChild(fileLabel("image", this.src, PICTURE_PROBLEMS[this.problem](pictureName(this.src))));
    return wrap;
  }
}

function pictureName(src: string): string {
  return src.split(/[\\/]/).pop() || src;
}

/** How tall each picture was the last time, so the page keeps its place when
 * one is drawn again. */
const drawnHeights = new Map<string, number>();

/** A picture has its real height now. The editor only measures its lines again
 * when something in it changed, and without that the arrow keys and clicks
 * below the picture would land on the wrong line. */
const pictureDrawn = StateEffect.define<string>();

/** A picture from the workspace. It sits beside the line that links to it and
 * never replaces it, so the caret, the selection and undo are unaffected. */
class PictureWidget extends WidgetType {
  readonly key: string;
  private readonly drawn: number | undefined;
  constructor(
    readonly file: PictureFile,
    readonly alt: string,
    readonly dims: { width?: number; height?: number } | undefined,
    readonly pictures: Pictures,
  ) {
    super();
    this.key = [file.relativePath, file.mtimeMs, file.size, dims?.width, dims?.height].join("|");
    this.drawn = drawnHeights.get(this.key);
  }
  eq(other: PictureWidget): boolean {
    return other.key === this.key && other.alt === this.alt && other.drawn === this.drawn;
  }
  /** Only the height became known: what is on the page stays. */
  updateDOM(dom: HTMLElement, _view: EditorView, from: PictureWidget): boolean {
    return from.key === this.key && from.alt === this.alt && dom.childElementCount > 0;
  }
  again(): PictureWidget {
    return new PictureWidget(this.file, this.alt, this.dims, this.pictures);
  }
  get estimatedHeight(): number {
    return this.drawn ?? -1;
  }
  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "wys-media-preview";
    if (this.drawn) wrap.style.minHeight = `${this.drawn}px`;
    const settle = (shown: HTMLElement): void => {
      wrap.replaceChildren(shown);
      wrap.style.minHeight = "";
      if (!wrap.isConnected) return;
      drawnHeights.set(this.key, wrap.offsetHeight);
      view.dispatch({ effects: pictureDrawn.of(this.key) });
    };
    const fail = (problem: PictureProblem): void => {
      settle(fileLabel("image", this.file.relativePath, PICTURE_PROBLEMS[problem](pictureName(this.file.relativePath))));
    };
    void this.pictures.load(this.file).then((got) => {
      if (typeof got === "string") { fail(got); return; }
      const url = URL.createObjectURL(got);
      const img = document.createElement("img");
      img.alt = this.alt || pictureName(this.file.relativePath);
      img.draggable = false;
      applyDims(img, this.dims);
      img.addEventListener("load", () => { URL.revokeObjectURL(url); settle(img); });
      img.addEventListener("error", () => { URL.revokeObjectURL(url); fail("unreadable"); });
      img.src = url;
    });
    // A click puts the caret at the end of the line the picture belongs to.
    wrap.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      e.preventDefault();
      view.dispatch({ selection: { anchor: view.state.doc.lineAt(view.posAtDOM(wrap)).to } });
      view.focus();
    });
    return wrap;
  }
}

/** Copy/cut yield raw markdown source, never rendered widget text.
 * Empty selections fall through to the default line-copy behavior. */
function rawClipboardHandlers(): Extension {
  const textOf = (view: EditorView): string | null => {
    const text = rawCopyText(view.state);
    return text ? text : null;
  };
  return EditorView.domEventHandlers({
    copy(e: ClipboardEvent, view: EditorView): boolean {
      const text = textOf(view);
      if (text === null || !e.clipboardData) return false;
      e.clipboardData.setData("text/plain", text);
      e.preventDefault();
      return true;
    },
    cut(e: ClipboardEvent, view: EditorView): boolean {
      const text = textOf(view);
      if (text === null || !e.clipboardData) return false;
      e.clipboardData.setData("text/plain", text);
      e.preventDefault();
      view.dispatch(
        view.state.changeByRange((r) =>
          r.empty ? { range: r } : { changes: { from: r.from, to: r.to }, range: EditorSelection.cursor(r.from) },
        ),
      );
      return true;
    },
  });
}

export type WysiwygOptions = {
  livePreview?: boolean;
  /** Raw source on the cursor line (off: marks stay hidden everywhere, the caret skips them). */
  reveal?: boolean;
  linkExists?: (target: string) => boolean;
  /** Finds and reads the pictures the note links to (absent = none are shown). */
  pictures?: Pictures;
  /** Reads the note title; a first heading that repeats it is hidden (kept in the file). */
  title?: () => string;
};

export function buildWysiwygDecorations(view: EditorView, opts?: WysiwygOptions): DecorationSet {
  if (opts?.livePreview === false) return Decoration.none;
  const state = view.state;
  const ranges = collectWysiwygRanges(state, view.viewport.from, view.viewport.to, {
    activeLines: opts?.reveal ? selectionActiveLines(state) : new Set<number>(),
    ...(opts?.linkExists ? { linkExists: opts.linkExists } : {}),
  });
  type Op = { from: number; to: number; value: Decoration };
  const ops: Op[] = [];
  for (const h of ranges.hide) ops.push({ from: h.from, to: h.to, value: hideDeco });
  for (const b of ranges.bullets) {
    ops.push({
      from: b.from,
      to: b.to,
      value: Decoration.replace({ widget: new ListMarkerWidget(b.ordered, b.number, b.depth, b.from) }),
    });
  }
  for (const p of ranges.pipes) {
    ops.push({ from: p.from, to: p.to, value: Decoration.replace({ widget: new PipeWidget(p.from) }) });
  }
  for (const c of ranges.callouts) {
    ops.push({
      from: c.from,
      to: c.to,
      value: Decoration.replace({ widget: new CalloutChipWidget(c.type, c.from) }),
    });
  }
  for (const f of ranges.footnoteRefs) {
    ops.push({
      from: f.from,
      to: f.to,
      value: Decoration.replace({ widget: new FootnoteRefWidget(f.id, f.from) }),
    });
  }
  for (const e of ranges.embeds) {
    ops.push({
      from: e.from,
      to: e.to,
      value: Decoration.replace({ widget: new EmbedWidget(e.target, e.from) }),
    });
  }
  for (const c of ranges.chips) {
    ops.push({ from: c.from, to: c.to, value: Decoration.replace({ widget: new ChipWidget(c.kind, c.label) }) });
  }
  for (const w of ranges.wikilinks) {
    ops.push({ from: w.from, to: w.to, value: Decoration.mark({ class: w.missing ? "wys-wikilink wys-wikilink-missing" : "wys-wikilink" }) });
  }
  for (const t of ranges.tasks) {
    ops.push({
      from: t.markerFrom,
      to: t.markerTo,
      value: Decoration.replace({ widget: new TaskWidget(t.checked, t.lineNo) }),
    });
  }
  for (const l of ranges.lineClasses) {
    if (l.line < 1 || l.line > state.doc.lines) continue;
    const pos = state.doc.line(l.line).from;
    ops.push({ from: pos, to: pos, value: Decoration.line({ class: l.cls }) });
  }
  // NOTE: media previews (block widgets) intentionally live OUTSIDE this
  // ViewPlugin. CodeMirror forbids block decorations via plugin-provided
  // (dynamic) decoration sets — TileUpdate throws "Block decorations may
  // not be specified via plugins" at EditorView creation (App.tsx:1405
  // PaneView crash on any note with an image/media line). They are
  // provided via a StateField below (`mediaPreviewField`), whose RangeSet
  // value counts as static and may carry block widgets.
  ops.sort((a, b) => a.from - b.from || a.to - b.to);
  const builder = new RangeSetBuilder<Decoration>();
  for (const op of ops) builder.add(op.from, op.to, op.value);
  return builder.finish();
}

/** Live-Markdown WYSIWYG extension: hidden marks + task widgets.
 *
 * Cursor-line reveal: decorations rebuild on selection movement so the
 * touched lines show raw source — arrows/Home/End can never strand the
 * cursor inside hidden text, because landing on a line reveals it.
 * Decoration rebuilds pause during IME composition so the composition
 * session is never disturbed. Pass `{ livePreview: false }` for plain
 * source (the `editor.livePreview` kill-switch). */
/** State-only media-preview decorations (full doc, no viewport/selection
 * dependency — previews never hide source so cursor-line reveal skips
 * them). Provided as a StateField VALUE (not a view function), which is
 * the only channel CodeMirror allows block widgets through. Rebuilds on
 * document change only; selection/viewport movement never touches it.
 * Fast path: edits that cannot affect media lines (no `!`, fence, or
 * wikilink chars in the changed text) just map existing decorations —
 * no full-document `collectWysiwygRanges` scan, so typing in large
 * notes stays O(change) instead of O(doc). */
export function buildMediaPreviewDecorations(state: EditorState, pictures?: Pictures): DecorationSet {
  const ranges = collectWysiwygRanges(state, 0, state.doc.length);
  const captions = new Set(ranges.lineClasses.filter((l) => l.cls === "wys-caption").map((l) => l.line));
  const builder = new RangeSetBuilder<Decoration>();
  for (const lineNo of ranges.mediaLines) {
    const line = state.doc.line(lineNo);
    const above: WidgetType[] = [];
    const below: WidgetType[] = [];
    for (const ref of mediaOnLine(line.text)) {
      if (insideCode(syntaxTree(state), line.from + ref.from)) continue;
      if (classifyAttachment(ref.target.replace(/[?#].*$/, "")) !== "image") {
        // `![[clip.mp4]]` already shows its name on the line.
        if (ref.form === "markdown") below.push(new FileWidget(ref.target));
        continue;
      }
      const found = pictures?.find(ref);
      if (!found) continue;
      if ("problem" in found) { below.push(new PictureProblemWidget(ref.target, found.problem)); continue; }
      const dims = mediaDimsOnLine(line.text.slice(ref.from, ref.to)) ?? undefined;
      (captions.has(lineNo) ? above : below).push(new PictureWidget(found.file, ref.alt, dims, pictures!));
    }
    for (const widget of above) builder.add(line.from, line.from, Decoration.widget({ widget, side: -1, block: true }));
    for (const widget of below) builder.add(line.to, line.to, Decoration.widget({ widget, side: 1, block: true }));
  }
  return builder.finish();
}

/** True when a document change could add/remove/move a media preview
 * (or toggle fenced-code which hides previews). Checks only the changed
 * ranges — old + new text — for `!` (markdown/wikilink image), fence
 * markers (``` / ~~~), and link chars, and the text just before it: the
 * closing brackets are there before the name is typed. Plain prose typing returns false
 * so the caller can `deco.map()` without a full-doc scan. */
export function mediaChangeAffectsPreviews(tr: { changes: { iterChanges: (cb: (fromA: number, toA: number, fromB: number, toB: number) => void) => void }; startState: { sliceDoc: (from: number, to: number) => string }; state: { sliceDoc: (from: number, to: number) => string } }): boolean {
  let hit = false;
  tr.changes.iterChanges((fromA, toA, fromB, toB) => {
    if (hit) return;
    // Bound the slice: a single paste could be huge; first 2k chars are
    // enough to detect a media/fence marker (previews need `!` or fence).
    const oldText = tr.startState.sliceDoc(fromA, Math.min(toA, fromA + 2000));
    const newText = tr.state.sliceDoc(fromB, Math.min(toB, fromB + 2000));
    const before = tr.state.sliceDoc(Math.max(0, fromB - 300), fromB);
    if (before.slice(before.lastIndexOf("\n") + 1).includes("![")) { hit = true; return; }
    const combined = `${oldText}\n${newText}`;
    if (combined.includes("!") || combined.includes("`") || combined.includes("~") || combined.includes("[[") || combined.includes("]]") || combined.includes("](")) {
      hit = true;
    }
  });
  return hit;
}

/** Tell an open editor to look its pictures up again: a file came, went or
 * changed, or the note moved. Pictures that are the same stay as they are. */
export const picturesChanged = StateEffect.define<null>();

function withHeight(deco: DecorationSet, key: string): DecorationSet {
  const again: Range<Decoration>[] = [];
  const isIt = (value: Decoration): boolean => value.spec.widget instanceof PictureWidget && value.spec.widget.key === key;
  for (const at = deco.iter(); at.value; at.next()) {
    if (isIt(at.value)) again.push(Decoration.widget({ ...at.value.spec, widget: (at.value.spec.widget as PictureWidget).again() }).range(at.from));
  }
  return deco.update({ filter: (_from, _to, value) => !isIt(value), add: again });
}

function mediaPreviewField(enabled: boolean, pictures: Pictures | undefined): Extension {
  const field = StateField.define<DecorationSet>({
    create: (state) => (enabled ? buildMediaPreviewDecorations(state, pictures) : Decoration.none),
    update: (deco, tr) => {
      if (!enabled) return Decoration.none;
      if (tr.effects.some((e) => e.is(picturesChanged))) return buildMediaPreviewDecorations(tr.state, pictures);
      const drawn = tr.effects.find((e) => e.is(pictureDrawn))?.value;
      if (drawn !== undefined) deco = withHeight(deco, drawn);
      if (!tr.docChanged) return deco.map(tr.changes);
      if (!mediaChangeAffectsPreviews(tr)) return deco.map(tr.changes);
      return buildMediaPreviewDecorations(tr.state, pictures);
    },
    provide: (f) => EditorView.decorations.from(f),
  });
  return field;
}

/** Frontmatter and a first heading that repeats the title are hidden on the
 * page and kept in the file. Static block replaces, so they come from a
 * StateField (a view plugin may not provide block decorations). */
export function hiddenBlockRanges(state: EditorState, title: string | undefined): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = [];
  const doc = state.doc;
  let next = 1;
  if (doc.lines >= 2 && /^---\s*$/.test(doc.line(1).text)) {
    const limit = Math.min(doc.lines, 500);
    for (let n = 2; n <= limit; n++) {
      if (/^(---|\.\.\.)\s*$/.test(doc.line(n).text)) {
        out.push({ from: 0, to: Math.min(doc.line(n).to + 1, doc.length) });
        next = n + 1;
        break;
      }
    }
  }
  if (title) {
    let n = next;
    while (n <= doc.lines && doc.line(n).text.trim() === "") n++;
    if (n <= doc.lines) {
      const m = /^#\s+(.*?)\s*#*\s*$/.exec(doc.line(n).text);
      if (m && m[1]!.trim().toLowerCase() === title.trim().toLowerCase()) {
        out.push({ from: doc.line(n).from, to: Math.min(doc.line(n).to + 1, doc.length) });
      }
    }
  }
  return out;
}

/** Tell an open editor that its note has a new title. */
export const titleChanged = StateEffect.define<null>();

function hiddenBlocksField(enabled: boolean, title: (() => string) | undefined): Extension {
  const build = (state: EditorState): DecorationSet => {
    if (!enabled) return Decoration.none;
    const b = new RangeSetBuilder<Decoration>();
    for (const r of hiddenBlockRanges(state, title?.())) b.add(r.from, r.to, Decoration.replace({ block: true }));
    return b.finish();
  };
  return StateField.define<DecorationSet>({
    create: build,
    update: (deco, tr) => (tr.docChanged || tr.effects.some((e) => e.is(titleChanged)) ? build(tr.state) : deco),
    provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((v) => v.state.field(f))],
  });
}

/** Faint hint on the empty line the caret is on. */
function emptyLineHint(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none;
      constructor(view: EditorView) { this.decorations = this.build(view); }
      update(u: ViewUpdate): void {
        if (u.docChanged || u.selectionSet || u.focusChanged) this.decorations = this.build(u.view);
      }
      build(view: EditorView): DecorationSet {
        const sel = view.state.selection.main;
        if (!view.hasFocus || !sel.empty) return Decoration.none;
        const line = view.state.doc.lineAt(sel.head);
        if (line.length > 0) return Decoration.none;
        return Decoration.set([Decoration.line({ class: "wys-empty-hint" }).range(line.from)]);
      }
    },
    { decorations: (v) => v.decorations },
  );
}

export function wysiwyg(opts?: WysiwygOptions): Extension {
  const enabled = opts?.livePreview !== false;
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = enabled ? buildWysiwygDecorations(view, opts) : Decoration.none;
      }
      update(update: ViewUpdate): void {
        if (!enabled) return;
        // IME composition owns the DOM mid-composition; rebuilding
        // decorations underneath it breaks the session. The next
        // non-composing update rebuilds from the settled document.
        if (update.view.composing) return;
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.selectionSet ||
          syntaxTree(update.state) !== syntaxTree(update.startState)
        ) {
          this.decorations = buildWysiwygDecorations(update.view, opts);
        }
      }
    },
    {
      decorations: (v) => v.decorations,
      // The caret skips hidden marks and widgets instead of landing inside them.
      provide: (p) => EditorView.atomicRanges.of((view) => view.plugin(p)?.decorations ?? Decoration.none),
    },
  );
  return [plugin, hiddenBlocksField(enabled, opts?.title), mediaPreviewField(enabled, opts?.pictures), rawClipboardHandlers(), ...(enabled ? [emptyLineHint()] : [])];
}
