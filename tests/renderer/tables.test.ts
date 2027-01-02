import { describe, expect, it } from "vitest";
import { EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { deleteCharBackward } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { collectWysiwygRanges } from "../../apps/desktop/src/renderer/editor/wysiwyg";
import { cellPadding, cellText, readAlign, readRow, tableGuards, tableKeys } from "../../apps/desktop/src/renderer/editor/tables";

const TABLE = "| Name | Count |\n|---|--:|\n| apple | 1 |\n| pear | 22 |\n";
type Session = { view: EditorView; text: () => string };
/** The text of a note with the caret at `‸`, and as much of a view as the keys use. */
function open(text: string): Session {
  const at = text.indexOf("‸");
  let state = EditorState.create({
    doc: text.replace("‸", ""),
    selection: { anchor: Math.max(at, 0) },
    extensions: [markdown({ base: markdownLanguage }), tableGuards()],
  });
  const view = { get state() { return state; }, dispatch: (spec: TransactionSpec) => { state = state.update(spec).state; } };
  return { view: view as unknown as EditorView, text: () => state.doc.toString() };
}
const shown = (s: Session): string => { const { head } = s.view.state.selection.main; const t = s.text(); return `${t.slice(0, head)}‸${t.slice(head)}`; };

describe("reading a row", () => {
  const cells = (text: string): string[] => readRow(text, 0).cells.map((c) => text.slice(c.from, c.to).trim());
  it("cuts at dividers, with or without the outer ones", () => {
    expect(cells("| a | b |")).toEqual(["a", "b"]);
    expect(cells("a | b")).toEqual(["a", "b"]);
    expect(cells("| a || b |")).toEqual(["a", "", "b"]);
    expect(cells("| `x \\| y` | b |")).toEqual(["`x \\| y`", "b"]);
    expect(cells("|")).toEqual([]);
  });
  it("reads the sides", () => {
    expect(readAlign("|:--|:-:|--:|---|")).toEqual(["left", "center", "right", null]);
  });
  it("hides the spaces around words, but not the ones just typed", () => {
    expect(cellPadding(" ab  ", { from: 10, to: 15 }, null)).toEqual([{ from: 10, to: 11 }, { from: 13, to: 15 }]);
    expect(cellPadding(" ab  ", { from: 10, to: 15 }, 14)).toEqual([{ from: 10, to: 11 }, { from: 14, to: 15 }]);
  });
  it("makes pasted text fit one cell", () => {
    expect(cellText("a\r\nb | c\n")).toBe("a<br>b \\| c");
  });
});

describe("writing in a table", () => {
  it("finds rows, cells and the line that hides", () => {
    const r = collectWysiwygRanges(open(TABLE).view.state, 0, TABLE.length);
    expect(r.tables).toEqual([{ from: 0, to: TABLE.length - 1, outer: 0 }]);
    expect(r.cells.map((c) => TABLE.slice(c.from, c.to))).toEqual(["| Name |", " Count |", "| apple |", " 1 |", "| pear |", " 22 |"]);
    expect(r.cells.filter((c) => c.cls.includes("wys-cell-right"))).toHaveLength(3);
    expect(r.lineClasses.filter((l) => l.cls === "wys-gone").map((l) => l.line)).toEqual([2]);
  });
  it("Tab and Shift+Tab go from cell to cell, and Tab at the end adds a row", () => {
    const s = open(TABLE.replace("apple", "apple‸"));
    tableKeys.next(s.view);
    expect(shown(s)).toContain("| apple | 1‸ |");
    tableKeys.previous(s.view);
    expect(shown(s)).toContain("| apple‸ | 1 |");
    for (let i = 0; i < 4; i++) tableKeys.next(s.view);
    expect(shown(s)).toContain("| pear | 22 |\n| ‸ |  |\n");
  });
  it("Enter goes down, adds a row, and leaves from an empty one", () => {
    const s = open(TABLE.replace("apple", "apple‸"));
    tableKeys.enter(s.view);
    expect(shown(s)).toContain("| pear‸ |");
    tableKeys.enter(s.view);
    expect(shown(s)).toContain("| ‸ |  |");
    tableKeys.enter(s.view);
    expect(shown(s)).toBe(`${TABLE}‸\n`);
  });
  it("deleting stays in the cell", () => {
    const s = open(TABLE.replace("apple", "‸apple"));
    deleteCharBackward(s.view);
    expect(s.text()).toBe(TABLE);
    const from = TABLE.indexOf("ple");
    const to = TABLE.indexOf("ar |");
    s.view.dispatch({ changes: { from, to }, userEvent: "delete.selection" });
    expect(s.text()).toBe("| Name | Count |\n|---|--:|\n| ap |  |\n| ar | 22 |\n");
  });
  it("whole rows can go", () => {
    const s = open(TABLE);
    const from = TABLE.indexOf("| apple");
    s.view.dispatch({ changes: { from, to: TABLE.indexOf("| pear") }, userEvent: "delete.selection" });
    expect(s.text()).toBe("| Name | Count |\n|---|--:|\n| pear | 22 |\n");
  });
  it("text put in a cell can't break the row", () => {
    const s = open(TABLE);
    const at = TABLE.indexOf("apple") + 5;
    s.view.dispatch({ changes: { from: at, insert: " pie\nor | fig" }, userEvent: "input.paste" });
    expect(s.text()).toContain("| apple pie<br>or \\| fig | 1 |");
  });
  it("leaves text outside tables alone", () => {
    const s = open("a | b‸\n");
    s.view.dispatch({ changes: { from: 5, insert: " | c\nd" }, userEvent: "input.paste" });
    expect(s.text()).toBe("a | b | c\nd\n");
  });
  it("keeps the marks around it: a table in a list adds a row with the same start", () => {
    const s = open("- x\n\n  | a |\n  |---|\n  | b‸ |\n");
    tableKeys.next(s.view);
    expect(s.text()).toContain("  | b |\n  |  |\n");
  });
});
