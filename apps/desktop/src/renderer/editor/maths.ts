import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import type { LanguageSupport } from "@codemirror/language";
import type { BlockContext, Element, Line, MarkdownConfig } from "@lezer/markdown";
import { codeLanguage } from "./code-colours";
import type { Drawer } from "./drawn-blocks";

/**
 * Formulas: `$…$`, `$$…$$`, and the `\(…\)` and `\[…\]` that AI chats write.
 * The parser knows them as parts of their own, so nothing inside is a mark.
 */

/** Something only a formula has. */
const FORMULA_SIGN = /[\\^_={}]/;

/** Where a formula that starts here ends, or -1. Money and paths aren't ones. */
export function inlineMathsEnd(text: string, at: number): number {
  const found = (re: RegExp): RegExpExecArray | null => { re.lastIndex = at; return re.exec(text); };
  if (text[at] === "\\") {
    const m = found(/\\\((?=\S|[ ]\S)([^\n]+?)\\\)/y);
    return m && (FORMULA_SIGN.test(m[1]!) || /^\s*[\p{L}\d][\d\s+\-*/<>|,.]*\s*$/u.test(m[1]!)) ? at + m[0].length : -1;
  }
  const big = found(/\$\$(?!\$)([^$\n]+)\$\$(?!\$)/y);
  if (big) return big[1]!.trim() ? at + big[0].length : -1;
  if (at > 0 && /[\\$\p{L}\p{N}]/u.test(text[at - 1]!)) return -1;
  const m = found(/\$(?![\s$])((?:\\.|[^$\\\n])*)(?<!\s)\$(?![$\p{L}\p{N}])/uy);
  if (!m) return -1;
  // "$5 (US$)": a sum with words after it.
  return /^\d/.test(m[1]!) && /\s/.test(m[1]!) && !/[\\^_=+*/<>-]/.test(m[1]!) ? -1 : at + m[0].length;
}

/** The sign that ends the block a line opens, or null. */
function blockStart(rest: string): { end: "$$" | "\\]"; oneLine: boolean } | null {
  const text = rest.trimEnd();
  const open = text.slice(0, 2);
  if (open !== "$$" && open !== "\\[") return null;
  const end = open === "$$" ? "$$" : "\\]";
  const inner = text.slice(2);
  if (inner === "") return { end, oneLine: false };
  if (inner.startsWith("$")) return null;
  const at = inner.indexOf(end);
  if (at < 0) return FORMULA_SIGN.test(inner) ? { end, oneLine: false } : null;
  const body = inner.slice(0, at);
  if (at !== inner.length - 2 || !body.trim()) return null;
  return end === "$$" || FORMULA_SIGN.test(body) ? { end, oneLine: true } : null;
}

/** How many quotes and lists the line is still in. */
const depthOf = (line: Line): number => (line as unknown as { depth: number }).depth;

const syntax: MarkdownConfig = {
  defineNodes: [{ name: "BlockMath", block: true }, { name: "MathMark" }, { name: "InlineMath" }],
  parseBlock: [{
    name: "BlockMath",
    before: "LinkReference",
    parse(cx: BlockContext, line: Line): boolean {
      if (line.indent - line.baseIndent >= 4) return false;
      const start = blockStart(line.text.slice(line.pos));
      if (!start) return false;
      const from = cx.lineStart + line.pos;
      const parts: Element[] = [cx.elt("MathMark", from, from + 2)];
      const close = (): void => { const to = cx.lineStart + line.text.trimEnd().length; parts.push(cx.elt("MathMark", to - 2, to)); };
      if (start.oneLine) { close(); cx.nextLine(); }
      else {
        // An empty line ends it too: without the closing sign, the rest of the
        // note would turn into a formula.
        while (cx.nextLine() && depthOf(line) >= cx.depth && line.text.slice(line.basePos).trim() !== "") {
          parts.push(...line.markers);
          if (!line.text.trimEnd().endsWith(start.end)) continue;
          close();
          cx.nextLine();
          break;
        }
      }
      cx.addElement(cx.elt("BlockMath", from, cx.prevLineEnd(), parts));
      return true;
    },
    endLeaf: (_cx, line) => line.indent - line.baseIndent < 4 && blockStart(line.text.slice(line.pos)) !== null,
  }],
  parseInline: [{
    name: "InlineMath",
    before: "Escape",
    parse(cx, next, pos) {
      if (next !== 36 && next !== 92) return -1;
      const end = inlineMathsEnd(cx.text, pos - cx.offset);
      return end < 0 ? -1 : cx.addElement(cx.elt("InlineMath", pos, pos + end - (pos - cx.offset)));
    },
  }],
};

/** How the editor reads a note. */
export const noteLanguage = (colours = true): LanguageSupport =>
  markdown({ base: markdownLanguage, extensions: [syntax], ...(colours ? { codeLanguages: codeLanguage } : {}) });

/** The formula between its signs. `$$` in a sentence is drawn large. */
export function formulaOf(text: string): { formula: string; large: boolean } {
  const wide = /^(?:\$\$|\\[([])/.test(text) ? 2 : 1;
  return { formula: text.slice(wide, text.length - wide).trim(), large: text.startsWith("$$") };
}

const PROBLEM = "This formula can't be drawn, so it is shown as written.";
let katex: typeof import("katex").default | null = null;

function draw(formula: string, into: HTMLElement, block: boolean): void {
  katex!.render(formula.replace(/\\label\s*\{[^}]*\}/g, ""), into, {
    displayMode: block, throwOnError: true, strict: "ignore", trust: false, maxSize: 20, maxExpand: 1000, output: "htmlAndMathml",
  });
}

/** Loads what draws formulas, the first time a note has one. */
async function load(): Promise<void> {
  const [drawing] = await Promise.all([import("katex"), import("katex/dist/katex.min.css")]);
  katex = drawing.default;
}

export const mathsDrawer: Drawer = {
  ready: () => katex !== null,
  load,
  draw: (formula, into) => draw(formula, into, true),
  problem: () => PROBLEM,
};

/** A formula in a sentence. What can't be drawn stays as it was written. */
export function drawInline(text: string, into: HTMLElement, done: () => void): void {
  const { formula, large } = formulaOf(text);
  const show = (): void => {
    try {
      draw(large ? `\\displaystyle ${formula}` : formula, into, false);
    } catch (error) {
      into.textContent = text;
      into.classList.add("wys-math");
      into.title = `${PROBLEM}\n${error instanceof Error ? error.message : ""}`.trim();
    }
  };
  if (katex) { show(); return; }
  into.textContent = formula;
  load().then(() => { show(); done(); }, () => { into.textContent = text; done(); });
}
