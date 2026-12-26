import { syntaxTree } from "@codemirror/language";
import { StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { toggleWrap } from "./format";

/**
 * Bold, italic, strikethrough and code with nothing selected.
 *
 * Pressing the shortcut writes nothing: it remembers the mark, and the next
 * words typed are wrapped in it. So an empty pair of marks never reaches the
 * file. Pressing it again, moving the caret or clicking away forgets it.
 */

type Pending = {
  marks: readonly string[];
  /** Where the words begin; an input method can rewrite them until it is done. */
  from: number;
};

const setPending = StateEffect.define<Pending | null>();

export const pendingMarks = StateField.define<Pending | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setPending)) return e.value;
    if (!value || (!tr.docChanged && !tr.selection)) return value;
    if (tr.isUserEvent("input.type.compose")) return value;
    // Spaces wait outside the marks: `** word**` would not be bold.
    let onlySpace = tr.docChanged && tr.isUserEvent("input");
    tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
      if (fromA !== toA || inserted.toString().trim() !== "") onlySpace = false;
    });
    return onlySpace ? { ...value, from: tr.state.selection.main.head } : null;
  },
});

const NAMES: Record<string, { node: string; label: string }> = {
  "**": { node: "StrongEmphasis", label: "Bold" },
  "*": { node: "Emphasis", label: "Italic" },
  "~~": { node: "Strikethrough", label: "Strikethrough" },
  "`": { node: "InlineCode", label: "Code" },
};

/** When only closing marks stand between the caret and the end of marked
 * words, the change that puts the caret after them. A space typed last moves
 * out too, because marks do not close after a space. */
export function stepOut(state: EditorState, mark: string): { from: number; to: number; insert: string; caret: number } | null {
  const head = state.selection.main.head;
  for (let n = syntaxTree(state).resolveInner(head, -1); n.parent; n = n.parent) {
    if (n.name === NAMES[mark]?.node && n.to > head && /^[*~`_]+$/.test(state.sliceDoc(head, n.to))) {
      return { from: head, to: head, insert: "", caret: n.to };
    }
  }
  const line = state.doc.lineAt(head);
  const before = line.text.slice(0, head - line.from);
  const after = line.text.slice(head - line.from);
  const words = before.trimEnd();
  if (words === before || !after.startsWith(mark) || /^[\p{L}\p{N}*~`]/u.test(after.slice(mark.length))) return null;
  const open = words.lastIndexOf(mark);
  if (open < 0 || !/^[^\s*~`]/.test(words.slice(open + mark.length))) return null;
  const space = before.slice(words.length);
  return { from: line.from + words.length, to: head + mark.length, insert: mark + space, caret: head + mark.length };
}

function toggleMark(view: EditorView, mark: string): boolean {
  const { state } = view;
  const sel = state.selection.main;
  const pending = state.field(pendingMarks, false) ?? null;
  const say = (on: boolean) => EditorView.announce.of(`${NAMES[mark]?.label ?? "Format"} ${on ? "on" : "off"}`);
  if (sel.empty) {
    const others = pending?.marks.filter((m) => m !== mark) ?? [];
    if (pending?.marks.includes(mark)) {
      view.dispatch({ effects: [setPending.of(others.length > 0 ? { marks: others, from: sel.head } : null), say(false)] });
      return true;
    }
    const out = pending ? null : stepOut(state, mark);
    if (out) {
      view.dispatch({ changes: out.from === out.to ? [] : { from: out.from, to: out.to, insert: out.insert }, selection: { anchor: out.caret }, effects: say(false) });
      return true;
    }
    const removed = toggleWrap(state, mark);
    if (removed.changes.length === 0) {
      view.dispatch({ effects: [setPending.of({ marks: [...others, mark], from: sel.head }), say(true)] });
      return true;
    }
  }
  const res = toggleWrap(state, mark);
  view.dispatch({ changes: res.changes, ...(res.selection ? { selection: res.selection } : {}), scrollIntoView: true });
  return true;
}

export const cmdBold = (view: EditorView): boolean => toggleMark(view, "**");
export const cmdItalic = (view: EditorView): boolean => toggleMark(view, "*");
export const cmdStrike = (view: EditorView): boolean => toggleMark(view, "~~");
export const cmdCode = (view: EditorView): boolean => toggleMark(view, "`");

/** Replaces `from..to` with `text` inside the waiting marks, caret after the words. */
function writeMarked(view: EditorView, marks: readonly string[], from: number, to: number, text: string): void {
  const lead = /^\s*/.exec(text)![0];
  const words = text.trim();
  const open = lead + marks.join("");
  view.dispatch({
    changes: { from, to, insert: open + words + [...marks].reverse().join("") + text.slice(lead.length + words.length) },
    selection: { anchor: from + open.length + words.length },
    effects: setPending.of(null),
    userEvent: "input.type",
    scrollIntoView: true,
  });
}

/** Input methods report the end of a word just before their last change lands. */
const COMPOSITION_SETTLE_MS = 60;

export function typingMarks(): Extension {
  return [
    pendingMarks,
    EditorView.inputHandler.of((view, from, to, text) => {
      const pending = view.state.field(pendingMarks);
      if (!pending || view.composing || text.trim() === "") return false;
      writeMarked(view, pending.marks, from, to, text);
      return true;
    }),
    EditorView.domEventHandlers({
      compositionend: (_e, view) => {
        setTimeout(() => {
          const pending = view.dom.isConnected && !view.composing ? view.state.field(pendingMarks) : null;
          const head = view.state.selection.main.head;
          if (!pending || head <= pending.from) return;
          const text = view.state.sliceDoc(pending.from, head);
          if (text.trim() !== "") writeMarked(view, pending.marks, pending.from, head, text);
        }, COMPOSITION_SETTLE_MS);
        return false;
      },
    }),
  ];
}
