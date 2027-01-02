import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { collectWysiwygRanges } from "../../apps/desktop/src/renderer/editor/wysiwyg";
import { inlineExtras, shortAddress, sourceAt } from "../../apps/desktop/src/renderer/editor/page-layout";

const stateOf = (doc: string, caret = 0): EditorState =>
  EditorState.create({ doc, selection: { anchor: caret }, extensions: [markdown({ base: markdownLanguage })] });
const read = (doc: string) => {
  const state = stateOf(doc);
  return collectWysiwygRanges(state, 0, doc.length);
};
/** The words on the page: hidden marks left out, swapped ones as `‹kind›`. */
function page(doc: string): string {
  const r = read(doc);
  const cuts = [
    ...[...r.hide, ...r.bullets, ...r.pipes, ...r.callouts, ...r.footnoteRefs].map((c) => ({ from: c.from, to: c.to, text: "" })),
    ...r.tasks.map((t) => ({ from: t.markerFrom, to: t.markerTo, text: "" })),
    ...r.swaps.map((s) => ({ from: s.from, to: s.to, text: `‹${s.kind}›` })),
  ].sort((a, b) => a.from - b.from);
  let out = "";
  let pos = 0;
  for (const c of cuts) { out += doc.slice(pos, c.from) + c.text; pos = Math.max(pos, c.to); }
  return out + doc.slice(pos);
}
const marked = (doc: string, cls: string): string[] => read(doc).marks.filter((m) => m.cls === cls).map((m) => doc.slice(m.from, m.to));
const linesWith = (doc: string, cls: string): number[] => read(doc).lineClasses.filter((l) => l.cls === cls).map((l) => l.line);

describe("numbers that point at a source", () => {
  const doc = "See [56][57] and [99].\n\n[56] One, https://a.bc/x; more\n[57] Two\n";
  it("keeps brackets that aren't links, and marks the ones with a source", () => {
    expect(page(doc)).toBe(doc);
    expect(marked(doc, "wys-cite")).toEqual(["[56]", "[57]"]);
    expect(marked(doc, "wys-nolink")).toContain("[99]");
  });
  it("stands each source beside its number", () => {
    expect(linesWith(doc, "wys-source")).toEqual([3, 4]);
    expect(marked(doc, "wys-source-number")).toEqual(["[56] ", "[57] "]);
  });
  it("leaves the sign after an address out of the link", () => {
    expect(marked(doc, "wys-nolink")).toContain(";");
  });
  it("finds the source, and a footnote", () => {
    expect(sourceAt(stateOf(doc), doc.indexOf("57") + 1)).toBe(doc.indexOf("[57] Two"));
    expect(sourceAt(stateOf("a[^n]\n\n[^n]: b\n"), 3)).toBe(7);
    expect(sourceAt(stateOf(doc), doc.indexOf("99"))).toBeNull();
  });
});

describe("links", () => {
  it("hides the name of a link that is explained, and the title", () => {
    expect(page("[Words][ref] [ref] [w](https://a.bc \"T\")\n\n[ref]: https://a.bc\n")).toContain("Words ref w\n");
  });
  it("keeps the start and the end of a long address", () => {
    const url = `https://www.example.gov.in/public/uploads/${"a%20b".repeat(20)}Above.pdf`;
    const cut = shortAddress(url)!;
    expect(url.slice(0, cut.from)).toBe("https://www.example.gov.in/public/uploads/");
    expect(url.slice(cut.to)).toMatch(/Above\.pdf$/);
    expect(shortAddress("https://a.bc/short")).toBeNull();
    expect(page(`Go ${url} now\n`)).toContain("uploads/‹cut›");
  });
  it("shows the whole address while the caret is in it", () => {
    const doc = `https://www.example.com/${"abc/".repeat(20)}\n`;
    expect(collectWysiwygRanges(stateOf(doc, 10), 0, doc.length, { focused: true }).swaps).toEqual([]);
  });
});

describe("blocks are whole", () => {
  it("quotes and coloured notes reach every line", () => {
    expect(linesWith("> a\n> b\n>\n> c\n", "wys-quote")).toEqual([1, 2, 3, 4]);
    const note = "> [!warning]- Title\n> b\n";
    expect(linesWith(note, "wys-callout")).toEqual([1, 2]);
    expect(linesWith(note, "wys-tone-warn")).toEqual([1, 2]);
    expect(page(note)).toBe(" Title\nb\n");
  });
  it("lists say how deep each line is, and hide the spaces that say so in the file", () => {
    const doc = "- a\n  - b\n    more\n";
    expect(page(doc)).toBe("a\nb\nmore\n");
    expect(read(doc).lineStyles.map((s) => s.style)).toEqual(["--depth: 1", "--depth: 2", "--depth: 2"]);
  });
  it("code keeps its own spaces, not the ones of the list it is in", () => {
    expect(page("- a\n\n  ```js\n  if (a)\n    b\n  ```\n")).toBe("a\n\njs\nif (a)\n  b\n\n");
  });
  it("heading underlines and comments take no room", () => {
    expect(linesWith("One\n===\n\n<!-- a\nb -->\n\nx\n", "wys-gone")).toEqual([2, 4, 5]);
  });
});

describe("web tags and small marks", () => {
  it("styles tags that come in pairs and leaves lone ones as words", () => {
    expect(page("<b>a</b> H<sub>2</sub>O a<br>b\n")).toBe("a H2O a‹break›b\n");
    expect(marked("press <kbd>Ctrl</kbd>\n", "wys-kbd")).toEqual(["Ctrl"]);
    expect(page("use <b> here\n")).toBe("use <b> here\n");
    expect(page("a <unknown>b</unknown>\n")).toBe("a <unknown>b</unknown>\n");
  });
  it("shows blocks it doesn't know as code", () => {
    expect(linesWith("<table>\n<tr><td>a</td></tr>\n</table>\n", "wys-codeblock")).toEqual([1, 2, 3]);
    expect(linesWith("<script>\nalert(1)\n</script>\n", "wys-codeblock")).toEqual([1, 2, 3]);
  });
  it("centres what the file centres", () => {
    expect(linesWith('<div align="center">\n  <h3>T</h3>\n</div>\n', "wys-centre")).toEqual([2]);
  });
  it("reads escapes, signs and highlights", () => {
    expect(page("\\*a\\* &amp; ==b==\n")).toBe("*a* ‹entity› b\n");
    expect(inlineExtras("a == b == c ==x== ===").highlights).toEqual([[12, 17]]);
  });
  it("tells maths from money", () => {
    expect(inlineExtras("$E=mc^2$").maths).toEqual([[0, 8]]);
    for (const money of ["$5 and $10", "US$5-$6", "$HOME and $PATH", "$a,$b"]) expect(inlineExtras(money).maths).toEqual([]);
    expect(page("x $a_1 * b_1 * \\, c$\n")).toBe("x a_1 * b_1 * \\, c\n");
    expect(page("$$\na^1 x^2\n$$\n")).toBe("\na^1 x^2\n\n");
  });
});
