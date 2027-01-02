/** The two columns Tags, Collections and Details share: a list of names on the
 * left, and the notes behind the chosen one on the right. */
import { useState, type JSX, type ReactNode } from "react";
import { Button } from "@takenotes/ui/dom";
import { firstLine, type DocumentIndexEntry } from "@takenotes/core/index/document";
import { dayLabel, plainInline } from "@takenotes/core/productivity/labels";
import { useRovingList } from "../hooks/use-roving-list";
import { displayPath, noteName } from "./types";

export type NameRow = { id: string; label: string; count: number; depth?: number };

export function SplitPage({ label, rows, current, onPick, foot, children }: {
  /** Names the list, for screen readers. */
  label: string;
  rows: NameRow[];
  current: string | null;
  onPick: (id: string) => void;
  /** Sits under the list, such as a button that adds to it. */
  foot?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  const { list, item } = useRovingList(rows.length, rows.findIndex((r) => r.id === current));
  return (
    <div className="split">
      <nav className="split-list" aria-label={label}>
        <div {...list}>
          {rows.map((r, i) => (
            <button key={r.id} type="button" className={`split-row${r.id === current ? " is-on" : ""}`} aria-current={r.id === current || undefined}
              title={r.label}
              style={r.depth ? { paddingInlineStart: 8 + r.depth * 16 } : undefined} {...item(i)} onClick={() => onPick(r.id)}>
              <span>{r.label}</span><small><i className="ui-visually-hidden">, </i>{r.count}<i className="ui-visually-hidden">{r.count === 1 ? " note" : " notes"}</i></small>
            </button>
          ))}
        </div>
        {foot}
      </nav>
      <div className="split-main">{children}</div>
    </div>
  );
}

export function folderOf(relativePath: string): string {
  const p = displayPath(relativePath);
  return p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
}

/** Long lists open in parts, so a tag on every note does not slow the page. */
const PART = 200;

export function MoreRows({ total, shown, onMore }: { total: number; shown: number; onMore: () => void }): JSX.Element | null {
  return total > shown ? <Button className="more-rows" onClick={onMore}>Show {Math.min(PART, total - shown)} more of {total - shown}</Button> : null;
}

export function useParts(key: string | null): [number, () => void] {
  const [state, setState] = useState({ key, shown: PART });
  const shown = state.key === key ? state.shown : PART;
  return [shown, () => setState({ key, shown: shown + PART })];
}

/** Notes with their folder, the day they changed and their first line. */
export function NoteList({ id, entries, today, onOpen, detail }: {
  /** What the list is about. A new one starts from the top again. */
  id: string;
  entries: DocumentIndexEntry[];
  today: string;
  onOpen: (rel: string) => void;
  /** Replaces the first line of the note. */
  detail?: (entry: DocumentIndexEntry) => string;
}): JSX.Element {
  const [shown, more] = useParts(id);
  const part = entries.slice(0, shown);
  const { list, item } = useRovingList(part.length);
  return (
    <>
      <div className="note-list" {...list}>
        {part.map((e, i) => (
          <button key={e.relativePath} type="button" className="note-item" title={displayPath(e.relativePath)} {...item(i)} onClick={() => onOpen(e.relativePath)}>
            <span className="note-item-top">
              <b>{noteName(e.relativePath)}</b>
              <small className="note-item-folder">{folderOf(e.relativePath)}</small>
              <small>{changed(e, today)}</small>
            </span>
            <span className="note-item-line">{detail ? detail(e) : plainInline(firstLine(e))}</span>
          </button>
        ))}
      </div>
      <MoreRows total={entries.length} shown={shown} onMore={more} />
    </>
  );
}

function changed(e: DocumentIndexEntry, today: string): string {
  const d = new Date(e.revision.mtimeMs);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return e.revision.mtimeMs > 0 ? dayLabel(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, today) : "";
}
