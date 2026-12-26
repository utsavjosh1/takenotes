import { describe, expect, it } from "vitest";
import { EditorState, type Transaction, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { cmdBold, cmdItalic, pendingMarks, stepOut } from "../../apps/desktop/src/renderer/editor/typing-marks";

const stateOf = (doc: string, at: number) =>
  EditorState.create({ doc, selection: { anchor: at }, extensions: [markdown({ base: markdownLanguage }), pendingMarks] });

/** The commands only read the state and dispatch, so no window is needed. */
function pane(doc: string, at: number) {
  const view = {
    state: stateOf(doc, at),
    dispatch(spec: TransactionSpec) { this.state = this.state.update(spec).state; },
  };
  return { view: view as unknown as EditorView, text: () => view.state.doc.toString(), waiting: () => view.state.field(pendingMarks)?.marks ?? [], run: (spec: TransactionSpec): Transaction => { const tr = view.state.update(spec); view.state = tr.state; return tr; } };
}

describe("bold with nothing selected", () => {
  it("writes nothing until words are typed, and a second press cancels", () => {
    const p = pane("ab", 1);
    cmdBold(p.view);
    expect(p.text()).toBe("ab");
    expect(p.waiting()).toEqual(["**"]);
    cmdItalic(p.view);
    expect(p.waiting()).toEqual(["**", "*"]);
    cmdBold(p.view);
    expect(p.waiting()).toEqual(["*"]);
    cmdItalic(p.view);
    expect(p.waiting()).toEqual([]);
    expect(p.text()).toBe("ab");
  });
  it("waits through spaces, and is forgotten when the caret moves or other text changes", () => {
    const p = pane("ab", 2);
    cmdBold(p.view);
    p.run({ changes: { from: 2, insert: " " }, selection: { anchor: 3 }, userEvent: "input.type" });
    expect(p.waiting()).toEqual(["**"]);
    p.run({ selection: { anchor: 0 } });
    expect(p.waiting()).toEqual([]);
    cmdBold(p.view);
    p.run({ changes: { from: 0, to: 1 }, userEvent: "delete.backward" });
    expect(p.waiting()).toEqual([]);
  });
  it("at the end of bold words it steps out instead of adding marks", () => {
    const p = pane("**word**", 6);
    cmdBold(p.view);
    expect(p.text()).toBe("**word**");
    expect(p.view.state.selection.main.head).toBe(8);
    expect(p.waiting()).toEqual([]);
  });
  it("removes an empty pair left by an older version", () => {
    const p = pane("a****b", 3);
    cmdBold(p.view);
    expect(p.text()).toBe("ab");
  });
});

describe("stepOut", () => {
  it("leaves nested marks together", () => {
    expect(stepOut(stateOf("***word***", 7), "*")).toMatchObject({ caret: 10, insert: "" });
  });
  it("moves a last space outside, where the marks still close", () => {
    expect(stepOut(stateOf("**word **", 7), "**")).toEqual({ from: 6, to: 9, insert: "** ", caret: 9 });
  });
  it("does not mistake the start of the next bold words for an end", () => {
    expect(stepOut(stateOf("**a** b **c**", 8), "**")).toBeNull();
    expect(stepOut(stateOf("plain", 3), "**")).toBeNull();
  });
});
