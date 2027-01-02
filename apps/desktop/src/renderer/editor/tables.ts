import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState, Prec, type Extension, type Line } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";

/**
 * Tables are drawn as a real grid, and every cell is still the text of the
 * file: the caret, selecting, undo and find work in it as anywhere else. The
 * keys below move between cells, and keep an edit in one cell from breaking
 * the rows around it.
 */

export type Span = { from: number; to: number };
export type TableRow = {
  /** What stands between the dividers, spaces included. */
  cells: Span[];
  /** Dividers, and the blank ends of the line. */
  edges: Span[];
};
export type Align = "left" | "center" | "right" | null;

/** Cuts a row at every `|` that isn't written as `\|`. */
export function readRow(text: string, at: number): TableRow {
  const pipes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "|") pipes.push(i);
  }
  const edges: Span[] = pipes.map((p) => ({ from: at + p, to: at + p + 1 }));
  const cells: Span[] = [];
  let start = 0;
  for (const end of [...pipes, text.length]) {
    const outside = pipes.length > 0 && (start === 0 || end === text.length) && text.slice(start, end).trim() === "";
    if (!outside) cells.push({ from: at + start, to: at + end });
    else if (end > start) edges.push({ from: at + start, to: at + end });
    start = end + 1;
  }
  return { cells, edges: edges.sort((a, b) => a.from - b.from) };
}

export function readAlign(text: string): Align[] {
  return readRow(text, 0).cells.map(({ from, to }) => {
    const cell = text.slice(from, to).trim();
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    return left && right ? "center" : right ? "right" : left ? "left" : null;
  });
}

/** The spaces around the words of a cell that needn't show. One stays in an
 * empty cell for the caret, and so do the ones typed just before it. */
export function cellPadding(text: string, cell: Span, caret: number | null): Span[] {
  const lead = /^\s*/.exec(text)![0].length;
  if (lead === text.length) {
    const from = Math.max(cell.from + 1, caret ?? 0);
    return from < cell.to ? [{ from, to: cell.to }] : [];
  }
  const tail = /\s*$/.exec(text)![0].length;
  const out: Span[] = [];
  if (lead > 0) out.push({ from: cell.from, to: cell.from + lead });
  const tailFrom = cell.to - tail;
  const from = caret !== null && caret > tailFrom && caret < cell.to ? caret : tailFrom;
  if (cell.to > from) out.push({ from, to: cell.to });
  return out;
}

export function tableAt(state: EditorState, pos: number): SyntaxNode | null {
  const tree = ensureSyntaxTree(state, Math.min(pos + 1, state.doc.length), 50) ?? syntaxTree(state);
  for (const side of [-1, 1] as const) {
    for (let node: SyntaxNode | null = tree.resolveInner(pos, side); node; node = node.parent) if (node.name === "Table") return node;
  }
  return null;
}

type Grid = { table: SyntaxNode; rows: Array<{ line: Line; row: TableRow }> };

function gridAt(state: EditorState, pos: number): Grid | null {
  const table = tableAt(state, pos);
  if (!table) return null;
  const rows: Grid["rows"] = [];
  for (let node = table.firstChild; node; node = node.nextSibling) {
    if (node.name !== "TableHeader" && node.name !== "TableRow") continue;
    const line = state.doc.lineAt(node.from);
    rows.push({ line, row: readRow(state.sliceDoc(node.from, line.to), node.from) });
  }
  return { table, rows };
}

/** Where the caret goes in a cell: after its words. */
function endOf(state: EditorState, cell: Span): number {
  const text = state.sliceDoc(cell.from, cell.to);
  const words = text.trimEnd().length;
  return words === 0 ? cell.from + Math.min(1, text.length) : cell.from + words;
}

function startOf(state: EditorState, cell: Span): number {
  const text = state.sliceDoc(cell.from, cell.to);
  return text.trim() === "" ? endOf(state, cell) : cell.from + /^\s*/.exec(text)![0].length;
}

function find(grid: Grid, pos: number): { row: number; cell: number } | null {
  const row = grid.rows.findIndex((r) => pos >= r.line.from && pos <= r.line.to);
  if (row < 0) return null;
  const cells = grid.rows[row]!.row.cells;
  const cell = cells.findIndex((c) => pos <= c.to);
  return { row, cell: cell < 0 ? cells.length - 1 : cell };
}

function emptyRow(state: EditorState, grid: Grid): string {
  const first = grid.rows[0]!;
  const lead = state.sliceDoc(first.line.from, Math.min(first.row.cells[0]?.from ?? first.line.from, first.row.edges[0]?.from ?? first.line.to));
  return `${/^\s*[-*+\d]/.test(lead) ? lead.replace(/[^\s>]/g, " ") : lead}|${"  |".repeat(first.row.cells.length)}`;
}

function addRow(view: EditorView, grid: Grid, column: number): boolean {
  const { state } = view;
  const end = state.doc.lineAt(grid.table.to).to;
  const text = emptyRow(state, grid);
  const at = text.indexOf("|") + 2 + column * 3;
  view.dispatch({ changes: { from: end, insert: state.lineBreak + text }, selection: { anchor: end + 1 + at }, scrollIntoView: true, userEvent: "input" });
  return true;
}

function move(by: 1 | -1) {
  return (view: EditorView): boolean => {
    const { main } = view.state.selection;
    const grid = gridAt(view.state, main.head);
    const at = grid && find(grid, main.head);
    if (!grid || !at) return false;
    const all = grid.rows.flatMap((r) => r.row.cells);
    const index = grid.rows.slice(0, at.row).reduce((n, r) => n + r.row.cells.length, 0) + at.cell + by;
    if (index < 0) return true;
    if (index >= all.length) return view.state.readOnly || addRow(view, grid, 0);
    view.dispatch({ selection: { anchor: endOf(view.state, all[index]!) }, scrollIntoView: true, userEvent: "select" });
    return true;
  };
}

/** Enter goes to the cell below. In the last row it adds one, and in an empty
 * last row it leaves the table. */
function enter(view: EditorView): boolean {
  const { state } = view;
  const { main } = state.selection;
  const grid = gridAt(state, main.head);
  const at = grid && find(grid, main.head);
  if (!grid || !at || state.readOnly) return false;
  const next = grid.rows[at.row + 1];
  // From past the last divider, the next row starts at its first cell.
  const column = main.head > (grid.rows[at.row]!.row.cells[at.cell]?.to ?? 0) ? 0 : at.cell;
  if (next) {
    const cell = next.row.cells[Math.min(column, next.row.cells.length - 1)];
    view.dispatch({ selection: { anchor: cell ? endOf(state, cell) : next.line.to }, scrollIntoView: true, userEvent: "select" });
    return true;
  }
  const here = grid.rows[at.row]!;
  if (at.row > 0 && here.row.cells.every((c) => state.sliceDoc(c.from, c.to).trim() === "")) {
    view.dispatch({ changes: { from: here.line.from, to: here.line.to }, selection: { anchor: here.line.from }, scrollIntoView: true, userEvent: "delete" });
    return true;
  }
  return addRow(view, grid, column);
}

/** The editor's own "down" steps over a table, because its rows are boxes. */
function enterBelow(view: EditorView, extend: boolean): boolean {
  const { state } = view;
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  if (line.number >= state.doc.lines) return false;
  const next = state.doc.line(line.number + 1);
  const grid = gridAt(state, next.to);
  const head = view.moveVertically(main, true).head;
  if (!grid || grid.rows[0]?.line.number !== next.number || (head <= line.to && head !== main.head)) return false;
  const x = view.coordsAtPos(main.head)?.left;
  const starts = grid.rows[0].row.cells.map((c) => startOf(state, c));
  const at = [...starts].reverse().find((s) => x === undefined || (view.coordsAtPos(s)?.left ?? 0) <= x) ?? starts[0];
  if (at === undefined) return false;
  view.dispatch({ selection: extend ? EditorSelection.range(main.anchor, at) : EditorSelection.cursor(at), scrollIntoView: true, userEvent: "select" });
  return true;
}

/** Up and down go to the cell above or below, once the caret is on the first or
 * last line of its own. */
function vertical(by: 1 | -1, extend: boolean) {
  return (view: EditorView): boolean => {
    const { state } = view;
    const { main } = state.selection;
    const grid = gridAt(state, main.head);
    const at = grid && find(grid, main.head);
    if (!grid || !at) return by > 0 && enterBelow(view, extend);
    const cell = grid.rows[at.row]!.row.cells[at.cell];
    const to = grid.rows[at.row + by]?.row.cells;
    if (!cell) return false;
    const caret = view.coordsAtPos(main.head);
    const { head } = view.moveVertically(main, by > 0);
    if (head !== main.head && head >= cell.from && head <= cell.to) return false;
    let anchor: number;
    if (to?.length) {
      const next = to[Math.min(at.cell, to.length - 1)]!;
      const start = startOf(state, next);
      anchor = Math.min(endOf(state, next), start + Math.max(0, main.head - startOf(state, cell)));
      const goal = caret && view.coordsAtPos(by > 0 ? start : endOf(state, next));
      const near = goal ? view.posAtCoords({ x: caret.left, y: (goal.top + goal.bottom) / 2 }) : null;
      if (near !== null && near >= start && near <= endOf(state, next)) anchor = near;
    } else {
      const line = by > 0 ? state.doc.lineAt(grid.table.to) : grid.rows[0]!.line;
      if (by > 0 ? line.number >= state.doc.lines : line.number <= 1) return true;
      anchor = by > 0 ? line.to + 1 : line.from - 1;
    }
    view.dispatch({ selection: extend ? EditorSelection.range(main.anchor, anchor) : EditorSelection.cursor(anchor), scrollIntoView: true, userEvent: "select" });
    return true;
  };
}

/** Home and End stay in the cell. */
function side(end: boolean, extend: boolean) {
  return (view: EditorView): boolean => {
    const { state } = view;
    const { main } = state.selection;
    const grid = gridAt(state, main.head);
    const at = grid && find(grid, main.head);
    const cell = grid && at ? grid.rows[at.row]!.row.cells[at.cell] : undefined;
    if (!cell) return false;
    const to = end ? endOf(state, cell) : startOf(state, cell);
    view.dispatch({ selection: extend ? EditorSelection.range(main.anchor, to) : EditorSelection.cursor(to), scrollIntoView: true, userEvent: "select" });
    return true;
  };
}

/** `|` after a space goes to the next cell, for anyone who writes tables by
 * hand. Anywhere else it is a letter of the cell. */
function typedDivider(): Extension {
  return EditorView.inputHandler.of((view, from, to, text) => {
    if (text !== "|" || from !== to) return false;
    const { state } = view;
    const grid = gridAt(state, from);
    const at = grid && find(grid, from);
    const row = grid && at ? grid.rows[at.row]! : null;
    const cell = row && at ? row.row.cells[at.cell] : undefined;
    if (!grid || !at || !row || !cell || from === row.line.to || from > cell.to) return false;
    const words = state.sliceDoc(cell.from, cell.to);
    if (words.trim() === "") return true;
    if (from < endOf(state, cell) || state.sliceDoc(from - 1, from) !== " ") return false;
    const next = row.row.cells[at.cell + 1];
    if (next) view.dispatch({ selection: { anchor: endOf(state, next) }, scrollIntoView: true, userEvent: "select" });
    return true;
  });
}

/** Text that can stand in a cell: on one line, with no divider of its own. */
export function cellText(text: string): string {
  return text.replace(/\r\n?|\n/g, "\n").replace(/^\n+|\n+$/g, "").replace(/\n+/g, "<br>").replace(/(?<!\\)\|/g, "\\|");
}

/** Deleting inside a table empties cells. Only whole rows go away. */
function keepGrid(): Extension {
  return EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || !(tr.isUserEvent("delete") || tr.isUserEvent("input.type") || tr.isUserEvent("input.paste"))) return tr;
    const { startState: state } = tr;
    let plain = true;
    tr.changes.iterChanges((from, to, _f, _t, inserted) => {
      // A letter in the middle of a cell needs no look at the whole table.
      const line = state.doc.lineAt(from);
      const at = from - line.from;
      if (to > from || /[|\n]/.test(inserted.toString()) || !/^[^|]*\|.*\|/.test(line.text) || at <= line.text.indexOf("|") || at > line.text.lastIndexOf("|")) plain = false;
    });
    if (plain) return tr;
    let changed = false;
    const changes: Array<{ from: number; to: number; insert?: string }> = [];
    tr.changes.iterChanges((from, to, _f, _t, inserted) => {
      const insert = inserted.toString();
      const grid = gridAt(state, from);
      const inside = grid && from >= grid.table.from - 3 && to <= grid.table.to && find(grid, from);
      if (!grid || !inside) { changes.push({ from, to, insert }); return; }
      const fromLine = state.doc.lineAt(from);
      const wholeRows = from === fromLine.from && (to === state.doc.lineAt(to).to || to === state.doc.lineAt(to).from) && to > from;
      const row = grid.rows[inside.row]!;
      // A last row that is still being typed by hand is only text.
      const unfinished = row.row.cells.length < grid.rows[0]!.row.cells.length || !/\|\s*$/.test(row.line.text);
      if (from === row.line.to && from === to && unfinished && inside.row === grid.rows.length - 1) { changes.push({ from, to, insert }); return; }
      const sameCell = row.row.cells.some((c) => from >= c.from && to <= c.to);
      const text = tr.isUserEvent("delete") ? insert : cellText(insert);
      const lastCell = row.row.cells[row.row.cells.length - 1];
      const firstCell = row.row.cells[0];
      // Past the last divider, or before the first: the words belong inside.
      if (from === to && text && firstCell && lastCell && (from > lastCell.to || from < firstCell.from)) {
        changed = true;
        const into = from > lastCell.to ? endOf(state, lastCell) : firstCell.from + Math.min(1, firstCell.to - firstCell.from);
        changes.push({ from: into, to: into, insert: text });
        return;
      }
      const own = sameCell && !insert && to > from ? row.row.cells.find((c) => from >= c.from && to <= c.to) : undefined;
      if (own && !wholeRows) {
        // A cell keeps the spaces beside its dividers.
        const words = state.sliceDoc(own.from, own.to);
        const a = Math.max(from, own.from + (/^\s/.test(words) ? 1 : 0));
        const b = Math.min(to, own.to - (/\s$/.test(words) && words.length > 1 ? 1 : 0));
        if (a !== from || b !== to) changed = true;
        if (b > a) changes.push({ from: a, to: b });
        return;
      }
      if (wholeRows || (sameCell && text === insert)) { changes.push({ from, to, insert }); return; }
      changed = true;
      let put = text;
      if (to === from || sameCell) { changes.push({ from, to, insert: put }); return; }
      for (const r of grid.rows) {
        for (const c of r.row.cells) {
          const a = Math.max(from, c.from);
          const b = Math.min(to, c.to);
          if (b <= a) continue;
          // A cell keeps the spaces beside its dividers.
          const words = state.sliceDoc(c.from, c.to);
          const lead = a === c.from ? Math.min(1, words.length) : 0;
          const tail = b === c.to && words.length > 1 ? 1 : 0;
          if (b - tail > a + lead) { changes.push({ from: a + lead, to: b - tail, insert: put }); put = ""; }
        }
      }
    });
    if (!changed) return tr;
    const at = changes[0];
    const head = at ? at.from + (at.insert?.length ?? 0) : tr.isUserEvent("delete.forward") ? state.selection.main.to : state.selection.main.from;
    return { changes, selection: EditorSelection.cursor(head), scrollIntoView: true, userEvent: tr.isUserEvent("delete") ? "delete" : "input" };
  });
}

/** A click beside a row puts the caret after the words of its last cell. */
function clickBeside(): Extension {
  return EditorState.transactionFilter.of((tr) => {
    const main = tr.newSelection.main;
    if (tr.docChanged || !tr.selection || !main.empty || !tr.isUserEvent("select") || tr.newSelection.ranges.length > 1) return tr;
    const line = tr.startState.doc.lineAt(main.head);
    if (main.head !== line.to || !line.text.includes("|")) return tr;
    const grid = gridAt(tr.startState, main.head);
    const cells = grid?.rows.find((r) => r.line.number === line.number)?.row.cells;
    const last = cells?.[cells.length - 1];
    return last && last.to < main.head ? [tr, { selection: { anchor: endOf(tr.startState, last) } }] : tr;
  });
}

/** A wide table moves sideways on its own, and follows the caret. */
function followCaret(): Extension {
  return EditorView.updateListener.of((u) => {
    if (!u.selectionSet && !u.docChanged) return;
    u.view.requestMeasure({
      key: "table-caret",
      read: (view) => {
        const { node } = view.domAtPos(view.state.selection.main.head);
        const box = (node instanceof Element ? node : node.parentElement)?.closest(".wys-table");
        const caret = box && box.scrollWidth > box.clientWidth ? view.coordsAtPos(view.state.selection.main.head) : null;
        if (!box || !caret) return null;
        const { left, right } = box.getBoundingClientRect();
        const by = caret.left < left + 16 ? caret.left - left - 16 : caret.right > right - 16 ? caret.right - right + 16 : 0;
        return by ? { box, by } : null;
      },
      write: (found) => { if (found) found.box.scrollLeft += found.by; },
    });
  });
}

/** The parts that only need the text, and no page. */
export const tableKeys = { next: move(1), previous: move(-1), enter };
export const tableGuards = (): Extension => [keepGrid(), clickBeside()];

export function tableEditing(): Extension {
  return [
    tableGuards(),
    followCaret(),
    typedDivider(),
    Prec.high(keymap.of([
      { key: "Tab", run: tableKeys.next, shift: tableKeys.previous },
      { key: "Enter", run: enter },
      { key: "ArrowUp", run: vertical(-1, false), shift: vertical(-1, true) },
      { key: "ArrowDown", run: vertical(1, false), shift: vertical(1, true) },
      { key: "Home", run: side(false, false), shift: side(false, true) },
      { key: "End", run: side(true, false), shift: side(true, true) },
    ])),
  ];
}
