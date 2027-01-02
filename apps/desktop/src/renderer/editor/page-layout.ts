import type { EditorState, Text } from "@codemirror/state";
import type { SyntaxNode, SyntaxNodeRef } from "@lezer/common";

/**
 * How the parts of a note are laid out on the page: lists, quotes, notes in a
 * colour, code, maths, web tags and links.
 *
 * Everything here only looks at the text and says what to hide, mark or swap.
 * Nothing changes the text itself.
 */

/** A piece of text shown as something else. */
export type SwapRange = { from: number; to: number; kind: "break" | "entity" | "cut" | "image" | "bullet"; text: string };
/** A piece of text that gets a class. */
export type MarkRange = { from: number; to: number; cls: string; title?: string };
export type LineStyle = { line: number; style: string };

export type LayoutSink = {
  /** A mark that hides unless something more important is there. */
  hide(from: number, to: number): void;
  /** A whole range that hides, whatever else is in it. */
  own(from: number, to: number): void;
  mark(from: number, to: number, cls: string, title?: string): void;
  swap(from: number, to: number, kind: SwapRange["kind"], text: string): void;
  line(line: number, cls: string): void;
  style(line: number, style: string): void;
  /** A line that takes no room, unless the caret is on it. */
  gone(line: number): void;
  /** Code-like text in which no mark means anything. */
  literal(from: number, to: number): void;
};

export type LayoutInput = {
  state: EditorState;
  from: number;
  to: number;
  /** Lines the caret is on while the note has focus. */
  touched: ReadonlySet<number>;
  sink: LayoutSink;
};

/** The `>` marks at the start of a line. */
const QUOTE_PREFIX = /^(?:[ \t]*>[ ]?)*/;
/** `> [!type]` opener, with the optional fold sign. */
export const CALLOUT_OPEN = /^(?:\s*>)+\s*\[!([A-Za-z0-9_-]+)\]([+-]?)/;
const SOURCE_LINE = /^\[(\d{1,4})\][ \t]+(?=\S)/;

const TONES: Record<string, string> = {
  tip: "ok", hint: "ok", success: "ok", check: "ok", done: "ok",
  warning: "warn", caution: "warn", attention: "warn", question: "warn", help: "warn", faq: "warn",
  danger: "bad", error: "bad", bug: "bad", failure: "bad", fail: "bad", missing: "bad",
};

// ---------- Links ----------

type LinkWords = { defined: Set<string>; sources: Map<string, number> };
const linkWords = new WeakMap<Text, LinkWords>();
const label = (text: string): string => text.replace(/^\[|\]$/g, "").trim().replace(/\s+/g, " ").toLowerCase();

/** The names and the numbered sources a note explains somewhere. */
export function linkWordsOf(state: EditorState): LinkWords {
  const known = linkWords.get(state.doc);
  if (known) return known;
  const found: LinkWords = { defined: new Set(), sources: new Map() };
  const text = state.doc.toString();
  for (const m of text.matchAll(/^(?:[ \t>]*)\[([^\]\n^][^\]\n]*)\]:/gm)) found.defined.add(label(m[1]!));
  for (const m of text.matchAll(/^\[(\d{1,4})\][ \t]+\S/gm)) if (!found.sources.has(m[1]!)) found.sources.set(m[1]!, m.index);
  linkWords.set(state.doc, found);
  return found;
}

/** False for `[words in brackets]` that lead nowhere: they stay as written. */
export function isRealLink(state: EditorState, link: SyntaxNode): boolean {
  if (link.name !== "Link" || link.getChild("URL")) return true;
  const text = state.sliceDoc(link.from, link.to);
  if (/^\[[\^!]/.test(text) || state.sliceDoc(link.from - 1, link.from) === "[") return true;
  const second = link.getChild("LinkLabel");
  const own = second ? state.sliceDoc(second.from, second.to) : "[]";
  return linkWordsOf(state).defined.has(label(own === "[]" ? (second ? text.slice(0, -2) : text) : own));
}

/** Where a `[12]` in the text, or a `[^note]`, is explained. */
export function sourceAt(state: EditorState, pos: number): number | null {
  const line = state.doc.lineAt(pos);
  for (const m of line.text.matchAll(/\[(\^?)([^\]\n]+)\]/g)) {
    const from = line.from + m.index;
    if (pos < from || pos > from + m[0].length) continue;
    if (!m[1]) {
      const at = linkWordsOf(state).sources.get(m[2]!);
      if (at !== undefined && at !== from) return at;
      continue;
    }
    const at = new RegExp(`^[ \\t]*\\[\\^${m[2]!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]:`, "m").exec(state.doc.toString())?.index;
    if (at !== undefined && at !== from) return at;
  }
  return null;
}

/** A long address keeps its start and its end. */
export function shortAddress(url: string): { from: number; to: number } | null {
  if (url.length <= 64) return null;
  const host = /^(?:[a-z][a-z0-9+.-]*:\/\/)?[^/?#]*\/?/i.exec(url)![0].length;
  const slash = url.lastIndexOf("/", 44);
  const from = Math.min(Math.max(host, slash + 1, 24), 48);
  const to = url.length - 14;
  return to - from > 8 ? { from, to } : null;
}

// ---------- Web tags ----------

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s[^<>]*?)?)(\/?)>/g;
const TAG_CLASS: Record<string, string> = {
  b: "wys-b", strong: "wys-b", i: "wys-i", em: "wys-i", cite: "wys-i", var: "wys-i", dfn: "wys-i",
  u: "wys-u", ins: "wys-u", s: "wys-s", del: "wys-s", strike: "wys-s", kbd: "wys-kbd",
  code: "wys-c", samp: "wys-c", tt: "wys-c", sub: "wys-sub", sup: "wys-sup", mark: "wys-mark",
  small: "wys-small", a: "wys-a", summary: "wys-b", dt: "wys-b",
  h1: "tok-heading tok-h1", h2: "tok-heading tok-h2", h3: "tok-heading tok-h3",
  h4: "tok-heading tok-h4", h5: "tok-heading tok-h5", h6: "tok-heading tok-h6",
};
/** Tags that only group words. */
const TAG_PLAIN = new Set(["span", "font", "center", "p", "div", "section", "article", "aside", "header", "footer", "main", "nav", "details", "ul", "ol", "li", "dl", "dd", "figure", "figcaption", "picture", "source", "abbr", "time", "q", "blockquote", "address", "hr", "wbr", "br", "img"]);
const known = (name: string): boolean => name in TAG_CLASS || TAG_PLAIN.has(name);
const attr = (attrs: string, name: string): string => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(attrs);
  return m?.[1] ?? m?.[2] ?? m?.[3] ?? "";
};

type Tag = { from: number; to: number; close: boolean; name: string; attrs: string };

function readTags(text: string, at: number): Tag[] {
  return [...text.matchAll(TAG)].map((m) => ({ from: at + m.index, to: at + m.index + m[0].length, close: m[1] === "/", name: m[2]!.toLowerCase(), attrs: m[3] ?? "" }));
}

/** Hides tags and styles what stands between them. A tag without its other
 * half stays in view in a sentence, where it may be meant as words. */
function showTags(tags: Tag[], sink: LayoutSink, block: boolean): void {
  const open: Tag[] = [];
  for (const tag of tags) {
    if (!known(tag.name)) continue;
    if (tag.name === "br") { sink.swap(tag.from, tag.to, "break", ""); continue; }
    if (tag.name === "img") {
      const src = attr(tag.attrs, "src");
      sink.swap(tag.from, tag.to, "image", attr(tag.attrs, "alt") || src.split(/[\\/]/).pop() || "Picture");
      continue;
    }
    if (tag.name === "wbr" || tag.name === "hr") { sink.own(tag.from, tag.to); continue; }
    if (!tag.close) {
      if (block && tag.name === "li") sink.swap(tag.from, tag.to, "bullet", "");
      else if (block) sink.own(tag.from, tag.to);
      open.push(tag);
      continue;
    }
    if (block) sink.own(tag.from, tag.to);
    const at = open.map((o) => o.name).lastIndexOf(tag.name);
    if (at < 0) continue;
    const [start] = open.splice(at);
    if (!block) { sink.own(start!.from, start!.to); sink.own(tag.from, tag.to); }
    const cls = TAG_CLASS[tag.name];
    if (cls && tag.from > start!.to) sink.mark(start!.to, tag.from, cls, tag.name === "a" ? attr(start!.attrs, "href") || undefined : undefined);
  }
}

// ---------- Everything together ----------

type Place = { depth: number; outer: number; indent: number; marker: number | null; quote: number; code: boolean };

/** Line numbers, for a walk in which most places are on the line of the last one. */
export function lineFinder(doc: Text): (pos: number) => number {
  let last = doc.line(1);
  return (pos) => {
    const at = Math.max(0, Math.min(pos, doc.length));
    if (at < last.from || at > last.to) last = doc.lineAt(at);
    return last.number;
  };
}

/** Takes part in one walk over the parts of a note: `enter` and `leave` for each
 * of them, and `finish` after the last. */
export function pageLayout({ state, from, to, touched, sink }: LayoutInput): {
  enter: (ref: SyntaxNodeRef) => boolean | void;
  leave: (ref: SyntaxNodeRef) => void;
  finish: () => void;
} {
  const { doc } = state;
  const lineNo = lineFinder(doc);
  const first = lineNo(from);
  const last = lineNo(Math.max(from, to - 1));
  const places = new Map<number, Place>();
  const place = (n: number): Place => {
    let p = places.get(n);
    if (!p) places.set(n, p = { depth: 0, outer: 0, indent: 0, marker: null, quote: 0, code: false });
    return p;
  };
  /** The lines of a node that are in view. */
  const linesOf = (node: { from: number; to: number }): { top: number; end: number; all: [number, number] } => {
    const top = lineNo(node.from);
    const end = lineNo(Math.max(node.from, node.to - 1));
    return { top, end, all: [Math.max(top, first), Math.min(end, last)] };
  };
  const prefixOf = (text: string): number => QUOTE_PREFIX.exec(text)![0].length;

  let lists = 0;
  let quotes = 0;
  let outer = 0;
  const inlineTags = new Map<number, Tag[]>();

  const code = (node: { from: number; to: number }, info: { open: boolean; close: boolean; cls?: string }): void => {
    const { top, end, all } = linesOf(node);
    const firstLine = doc.line(top);
    const base = Math.max(0, node.from - firstLine.from - prefixOf(firstLine.text));
    for (let n = all[0]; n <= all[1]; n++) {
      const line = doc.line(n);
      const p = place(n);
      p.code = true;
      if (quotes === 0) p.outer = lists;
      sink.line(n, "wys-codeblock");
      if (info.cls) sink.line(n, info.cls);
      if (n === top) sink.line(n, "wys-code-first");
      if (n === end) sink.line(n, "wys-code-last");
      if ((n === top && info.open) || (n === end && info.close)) sink.line(n, "wys-code-fence");
      const at = prefixOf(line.text);
      const space = /^[ \t]*/.exec(line.text.slice(at))![0];
      const cut = n === top ? (node.from - line.from - at <= space.length ? node.from - line.from - at : 0) : Math.min(base, space.length);
      if (cut > 0 && !(n === top && p.marker !== null)) sink.own(line.from + at, line.from + at + cut);
      const columns = [...space.slice(cut)].reduce((sum, ch) => sum + (ch === "\t" ? 4 : 1), 0);
      sink.style(n, `--hang: ${Math.min(columns + 2, 40)}`);
    }
  };

  const enter = (ref: SyntaxNodeRef): boolean | void => {
    switch (ref.name) {
      case "ListItem": {
        const mark = ref.node.getChild("ListMark");
        lists += 1;
        if (!mark) return;
        const line = doc.lineAt(mark.from);
        const prefix = prefixOf(line.text);
        const gap = /^[ \t]*/.exec(state.sliceDoc(mark.to, line.to))![0].length;
        const indent = mark.to - line.from - prefix + Math.min(Math.max(gap, 1), 4);
        const { all } = linesOf(ref);
        for (let n = all[0]; n <= all[1]; n++) {
          const p = place(n);
          p.depth = lists;
          p.indent = indent;
          p.marker = n === line.number ? mark.from : null;
        }
        return;
      }
      case "Blockquote": {
        if (quotes === 0) outer = lists;
        quotes += 1;
        const { top, end, all } = linesOf(ref);
        const callout = quotes === 1 ? CALLOUT_OPEN.exec(doc.line(top).text) : null;
        for (let n = all[0]; n <= all[1]; n++) {
          const p = place(n);
          p.quote = quotes;
          p.outer = outer;
          if (quotes > 1) continue;
          sink.line(n, "wys-quote");
          if (!callout) continue;
          const type = callout[1]!.toLowerCase();
          sink.line(n, "wys-callout");
          sink.line(n, `wys-callout-${type}`);
          if (TONES[type]) sink.line(n, `wys-tone-${TONES[type]}`);
          if (n === top) sink.line(n, "wys-callout-first");
          if (n === end) sink.line(n, "wys-callout-last");
        }
        return;
      }
      case "FencedCode": {
        const marks = ref.node.getChildren("CodeMark");
        const top = lineNo(ref.from);
        const end = lineNo(ref.to - 1);
        const closed = marks.length > 1 && lineNo(marks[marks.length - 1]!.from) === end;
        code(ref, { open: true, close: closed });
        for (const mark of marks) if (!touched.has(lineNo(mark.from))) sink.own(mark.from, mark.to);
        const info = ref.node.getChild("CodeInfo");
        if (!info && top >= first && !touched.has(top)) sink.line(top, "wys-code-bare");
        if (info && top >= first) sink.mark(info.from, info.to, "wys-code-lang");
        return;
      }
      case "CodeBlock": {
        const before = doc.line(Math.max(1, lineNo(ref.from) - 1)).text;
        if (/^\s*\[\^[^\]]+\]:/.test(before)) return;
        code(ref, { open: false, close: false });
        return;
      }
      case "Paragraph": {
        if (ref.to - ref.from > 20_000 || state.sliceDoc(ref.from, ref.from + 2) !== "$$") return;
        const text = state.sliceDoc(ref.from, ref.to).trimEnd();
        if (text.length < 5 || !text.endsWith("$$")) return;
        const openAlone = /^\$\$[ \t]*\n/.test(text);
        const closeAlone = /\n[ \t>]*\$\$$/.test(text);
        code({ from: ref.from, to: ref.from + text.length }, { open: openAlone, close: closeAlone, cls: "wys-math-block" });
        sink.literal(ref.from, ref.to);
        const end = ref.from + text.length;
        if (!openAlone || !touched.has(lineNo(ref.from))) sink.own(ref.from, ref.from + 2);
        if (!closeAlone || !touched.has(lineNo(end))) sink.own(end - 2, end);
        return;
      }
      case "SetextHeading1":
      case "SetextHeading2": {
        const mark = ref.node.getChild("HeaderMark");
        const level = ref.name.endsWith("1") ? "wys-h1" : "wys-h2";
        const { all } = linesOf(ref);
        for (let n = all[0]; n <= all[1]; n++) sink.line(n, level);
        if (mark) sink.gone(lineNo(mark.from));
        return;
      }
      case "Link":
      case "Image": {
        const title = ref.node.getChild("LinkTitle");
        if (title) {
          const space = /\s*$/.exec(state.sliceDoc(ref.from, title.from))![0].length;
          sink.hide(title.from - space, title.to);
        }
        if (ref.name === "Image") return;
        if (isRealLink(state, ref.node)) {
          const second = ref.node.getChild("LinkLabel");
          if (second) sink.hide(second.from, second.to);
          return;
        }
        const { sources } = linkWordsOf(state);
        const line = doc.lineAt(ref.from);
        for (const m of state.sliceDoc(ref.from, ref.to).matchAll(/\[(\d{1,4})\]/g)) {
          const at = ref.from + m.index;
          if (at !== line.from && sources.has(m[1]!)) sink.mark(at, at + m[0].length, "wys-cite", "Ctrl+click to go to this source");
        }
        sink.mark(ref.from, ref.to, "wys-nolink");
        return;
      }
      case "LinkReference": {
        const url = ref.node.getChild("URL");
        if (state.sliceDoc(ref.from, ref.from + 2) === "[^") {
          // A one-word footnote reads as an address to the parser.
          if (url && !/^[a-z]+:|^www\./i.test(state.sliceDoc(url.from, url.to))) sink.mark(url.from, url.to, "wys-nolink");
        } else {
          const { all } = linesOf(ref);
          for (let n = all[0]; n <= all[1]; n++) sink.line(n, "wys-link-note");
        }
        return;
      }
      case "URL": {
        const parent = ref.node.parent;
        const inBrackets = parent && (parent.name === "Link" || parent.name === "Image");
        if (inBrackets) return;
        const url = state.sliceDoc(ref.from, ref.to);
        const tail = /[;'"”’]+$/.exec(url);
        if (tail) sink.mark(ref.to - tail[0].length, ref.to, "wys-nolink");
        if (state.selection.ranges.some((r) => r.head >= ref.from && r.head <= ref.to) && touched.size > 0) return;
        const cut = shortAddress(url);
        if (cut) sink.swap(ref.from + cut.from, ref.from + cut.to, "cut", url);
        return;
      }
      case "Escape":
        sink.own(ref.from, ref.from + 1);
        return;
      case "HardBreak":
        if (state.sliceDoc(ref.from, ref.from + 1) === "\\") sink.own(ref.from, ref.from + 1);
        return;
      case "Entity":
        sink.swap(ref.from, ref.to, "entity", state.sliceDoc(ref.from, ref.to));
        return;
      case "Subscript":
        sink.mark(ref.from, ref.to, "wys-sub");
        return;
      case "Superscript":
        sink.mark(ref.from, ref.to, "wys-sup");
        return;
      case "HTMLTag": {
        const at = ref.node.parent?.from ?? 0;
        const tags = inlineTags.get(at) ?? [];
        tags.push(...readTags(state.sliceDoc(ref.from, ref.to), ref.from));
        inlineTags.set(at, tags);
        return;
      }
      case "Comment":
        sink.own(ref.from, ref.to);
        return false;
      case "CommentBlock": {
        const { all } = linesOf(ref);
        for (let n = all[0]; n <= all[1]; n++) sink.gone(n);
        return false;
      }
      case "HTMLBlock": {
        htmlBlock(ref);
        return false;
      }
    }
  };

  const htmlBlock = (ref: { from: number; to: number }): void => {
    const text = ref.to - ref.from > 20_000 ? "" : state.sliceDoc(ref.from, ref.to);
    const tags = readTags(text, ref.from);
    if (!text || tags.some((t) => !known(t.name))) {
      code(ref, { open: false, close: false });
      return;
    }
    showTags(tags, sink, true);
    for (const m of text.matchAll(/<!--[\s\S]*?-->/g)) sink.own(ref.from + m.index, ref.from + m.index + m[0].length);
    for (const m of text.matchAll(/&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi)) sink.swap(ref.from + m.index, ref.from + m.index + m[0].length, "entity", m[0]);
    const centred = /^\s*<center>|^\s*<[a-z\d]+\s[^<>]*(?:align\s*=\s*["']?center|text-align:\s*center)/i.test(text);
    const { all } = linesOf(ref);
    for (let n = all[0]; n <= all[1]; n++) {
      const line = doc.line(n);
      if (line.text.trim() === "") continue;
      const rest = line.text.replace(/<!--.*?-->/g, "").replace(TAG, (whole, _close, name: string) => (/^(img|li|hr)$/i.test(name) ? "x" : whole === "<br>" ? "x" : ""));
      if (rest.trim() === "") { sink.gone(n); continue; }
      if (centred) sink.line(n, "wys-centre");
      if (/^\s*<hr\b/i.test(line.text)) sink.line(n, "wys-hr");
      const space = /^[ \t]*/.exec(line.text)![0].length;
      if (space > 0) sink.own(line.from, line.from + space);
    }
  };

  const leave = (ref: SyntaxNodeRef): void => {
    if (ref.name === "ListItem") lists -= 1;
    else if (ref.name === "Blockquote") quotes -= 1;
  };
  const finish = (): void => {
    for (const tags of inlineTags.values()) showTags(tags, sink, false);

    for (const [n, p] of places) {
      const line = doc.line(n);
      if (p.outer > 0) { sink.line(n, "wys-in"); sink.style(n, `--outer: ${p.outer}`); }
      if (p.quote > 1) { sink.line(n, "wys-quote-deep"); sink.style(n, `--quote: ${Math.min(p.quote, 6)}`); }
      const depth = Math.max(0, p.depth - p.outer);
      if (p.code || p.depth === 0 || line.text.trim() === "") continue;
      const at = prefixOf(line.text);
      const space = /^[ \t]*/.exec(line.text.slice(at))![0].length;
      const cut = p.marker !== null ? Math.min(space, Math.max(0, p.marker - line.from - at)) : Math.min(space, p.indent);
      if (cut > 0) sink.own(line.from + at, line.from + at + cut);
      // `- > words`: the spaces before the quote mark are the list's.
      const lead = at > 0 ? /^[ \t]*/.exec(line.text)![0].length : 0;
      if (lead > 0) sink.own(line.from, line.from + lead);
      if (depth === 0) continue;
      sink.line(n, "wys-li");
      if (p.marker !== null) sink.line(n, "wys-li-first");
      sink.style(n, `--depth: ${Math.min(depth, 12)}`);
    }

    for (let n = first; n <= last; n++) {
      const line = doc.line(n);
      const source = SOURCE_LINE.exec(line.text);
      if (!source || places.get(n)?.code) continue;
      sink.line(n, "wys-source");
      sink.mark(line.from, line.from + source[0].length, "wys-source-number");
    }
  };
  return { enter, leave, finish };
}

/** `==highlight==` and `$maths$` inside one line. */
export function inlineExtras(text: string): { highlights: Array<[number, number]>; maths: Array<[number, number]> } {
  const spans = (re: RegExp): Array<[number, number]> => [...text.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);
  return {
    highlights: text.includes("==") ? spans(/(?<!=)==(?=[^\s=])[^\n]*?[^\s=]==(?!=)|(?<!=)==[^\s=]==(?!=)/g) : [],
    maths: text.includes("$") ? spans(/(?<![\\$\p{L}\p{N}])\$(?![\s$])[^$\n]*?(?<![\s\\])\$(?![$\p{L}\p{N}])/gu) : [],
  };
}
