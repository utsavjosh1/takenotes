import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import { drawnField, findDrawnBlocks } from "../../apps/desktop/src/renderer/editor/drawn-blocks";
import { formulaOf, inlineMathsEnd, noteLanguage } from "../../apps/desktop/src/renderer/editor/maths";
import { collectWysiwygRanges } from "../../apps/desktop/src/renderer/editor/wysiwyg";

const stateOf = (doc: string, caret = 0): EditorState => EditorState.create({ doc, selection: { anchor: caret }, extensions: [noteLanguage(false), drawnField] });
const nodes = (doc: string, name: string): string[] => {
  const out: string[] = [];
  syntaxTree(stateOf(doc)).iterate({ enter: (n) => { if (n.name === name) out.push(doc.slice(n.from, n.to)); } });
  return out;
};
const blocks = (doc: string) => findDrawnBlocks(stateOf(doc));

describe("formulas in a sentence", () => {
  it.each(["$E=mc^2$", "$x$", "$2 + 2$", "$$x^2$$", "\\(a_1 + b\\)", "\\(x\\)", "$\\$5 + x$", "$a*b*c$"])("knows %s", (text) => {
    expect(inlineMathsEnd(text, 0)).toBe(text.length);
    expect(nodes(`so ${text}, then\n`, "InlineMath")).toEqual([text]);
  });
  it.each(["$5 and $10", "US$5-$6", "$HOME and $PATH", "$a,$b", "it is $5 (US$) now", "$ x $", "\\$x$", "`$x$`", "$$", "$$$", "\\(see the note\\)", "f\\(x y z words\\)"])("leaves %s as words", (text) => {
    expect(nodes(`${text}\n`, "InlineMath")).toEqual([]);
  });
  it("takes nothing inside for a mark", () => {
    const doc = "x $a_1 * b_1 * \\, c$ and $[[a]] ==b== %%c%%$\n";
    const r = collectWysiwygRanges(stateOf(doc), 0, doc.length);
    expect(r.swaps.map((s) => s.kind)).toEqual(["maths", "maths"]);
    expect([...r.hide, ...r.wikilinks, ...r.marks]).toEqual([]);
  });
  it("shows the text while the caret is in it", () => {
    const doc = "x $a$ y\n";
    const at = (caret: number, focused: boolean) => collectWysiwygRanges(stateOf(doc, caret), 0, doc.length, { focused });
    expect(at(3, true).swaps).toEqual([]);
    expect(at(3, true).marks).toMatchObject([{ from: 2, to: 5, cls: "wys-math" }]);
    expect(at(3, false).swaps).toHaveLength(1);
    expect(at(7, true).swaps).toHaveLength(1);
  });
  it("takes the signs off", () => {
    expect(formulaOf("$ab$")).toEqual({ formula: "ab", large: false });
    expect(formulaOf("$$ab$$")).toEqual({ formula: "ab", large: true });
    expect(formulaOf("\\(ab\\)")).toEqual({ formula: "ab", large: false });
  });
});

describe("formulas on lines of their own", () => {
  it.each([
    ["$$\na\n- b\n= c\n$$\n", "a\n- b\n= c"],
    ["$$ x^2 $$\n", "x^2"],
    ["words\n$$\nx\n$$\nwords\n", "x"],
    ["\\[\nx\n\\]\n", "x"],
    ["\\[ x^2 \\]\n", "x^2"],
    ["$$\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}$$\n", "\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}"],
    ["> $$\n> x\n> + y\n> $$\n", "x\n+ y"],
    ["- a\n\n  $$\n  x\n  $$\n", "x"],
    ["```math\nx\n```\n", "x"],
  ])("reads %j", (doc, source) => {
    expect(blocks(doc).map((b) => b.source)).toEqual([source]);
  });
  it.each(["$$\nx\n\nwords\n", "$$\n$$\n", "- $$x$$\n", "$$$ cheap\n", "$$ is slang\n", "\\[1\\] A source\n", "\\[x\\]\n", "    $$\n    x\n    $$\n", "```\n$$\nx\n$$\n```\n"])("does not draw %j", (doc) => {
    expect(blocks(doc)).toEqual([]);
  });
  it("leaves the rest of the note alone when the end is missing", () => {
    expect(nodes("$$\nx\n\n# Head\n", "ATXHeading1")).toEqual(["# Head"]);
    expect(nodes("> $$\n> x\n\n# Head\n", "ATXHeading1")).toEqual(["# Head"]);
    expect(nodes("- $$\n  x\n- y\n", "ListItem")).toHaveLength(2);
  });
  it("covers whole lines, and puts the caret in the formula", () => {
    const doc = "a\n\n> $$\n> x\n> yy\n> $$\n\nb\n";
    const [b] = blocks(doc);
    expect(doc.slice(b!.from, b!.to)).toBe("> $$\n> x\n> yy\n> $$");
    expect(b).toMatchObject({ quoted: true, outer: 0, first: doc.indexOf("x") + 1, last: doc.indexOf("yy") + 2 });
  });
  it("opens where something in it is selected, and nowhere else", () => {
    const doc = "a\n\n$$\nx\n$$\n\nb\n";
    const shown = (from: number, to: number): boolean[] => {
      const state = stateOf(doc).update({ selection: { anchor: from, head: to } }).state;
      const out: boolean[] = [];
      const deco = state.facet(EditorView.decorations).map((d) => (typeof d === "function" ? null : d)).find((d) => d && d.size > 0)!;
      for (const at = deco.iter(); at.value; at.next()) out.push(at.from === at.to);
      return out;
    };
    expect(shown(6, 7)).toEqual([true]);
    expect(shown(6, 6)).toEqual([false]);
    expect(shown(0, 1)).toEqual([false]);
  });
});
