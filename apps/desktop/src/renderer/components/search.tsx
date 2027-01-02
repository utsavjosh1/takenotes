import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from "react";
import { Button, Checkbox, IconButton, Input, Select } from "@takenotes/ui/dom";
import { moveRovingIndex } from "@takenotes/ui";
import { HITS_PER_NOTE, matchSnippet, NOTES_PER_PAGE, SEARCH_FILTERS, type NoteHits } from "@takenotes/core/search/hits";
import { Icon } from "./icons";
import { displayPath, parentDir } from "./types";

export type SearchPanelProps = {
  query: string;
  onQuery: (q: string) => void;
  searching: boolean;
  searchError: string | null;
  notes: NoteHits[];
  matchCase: boolean;
  onMatchCase: (v: boolean) => void;
  context: number;
  onContext: (n: number) => void;
  onOpen: (rel: string, line?: number) => void;
  /** Workspace-index completeness notice: shown when safety bounds may have omitted notes. */
  notice: string | null;
  /** True when Search was just opened: the field takes the caret, then `onFocused` clears it. */
  focusRequest?: boolean;
  onFocused?: () => void;
};

/** Words to emphasise in a hit line: plain words from the query, minus operators and negations. */
function termsFrom(query: string, matchCase: boolean): RegExp | null {
  const words: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(query)) !== null) {
    const w = m[1] ?? m[2]!;
    if (m[2] !== undefined && (w.startsWith("-") || w.includes(":") || /^[()[\]]/.test(w) || w === "OR" || w === "AND")) continue;
    if (w) words.push(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  }
  return words.length === 0 ? null : new RegExp(`(${words.join("|")})`, matchCase ? "g" : "gi");
}

function Marked({ text, re }: { text: string; re: RegExp | null }): JSX.Element {
  if (!re) return <>{text}</>;
  return <>{text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part))}</>;
}

const plural = (n: number, one: string, many: string): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function SearchPanel(p: SearchPanelProps): JSX.Element {
  const { query, searching, searchError, notes } = p;
  const inputRef = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useState(false);
  const [shown, setShown] = useState(NOTES_PER_PAGE);
  /** Notes whose matching lines are all shown. */
  const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
  // One Tab stop for the whole result list; arrows, Home and End move focus.
  const listRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(0);
  useEffect(() => { setShown(NOTES_PER_PAGE); setWhole(new Set()); setFocused(0); }, [query, p.matchCase]);
  const { focusRequest, onFocused } = p;
  useLayoutEffect(() => {
    if (!focusRequest) return;
    inputRef.current?.focus();
    inputRef.current?.select();
    onFocused?.();
  }, [focusRequest, onFocused]);
  const re = useMemo(() => termsFrom(query, p.matchCase), [query, p.matchCase]);
  const idle = query.trim() === "";
  const totalHits = useMemo(() => notes.reduce((n, x) => n + Math.max(x.total, 1), 0), [notes]);
  const narrowed = p.matchCase || p.context > 0;

  const addFilter = (insert: string): void => {
    const sep = query === "" || query.endsWith(" ") ? "" : " ";
    p.onQuery(`${query}${sep}${insert}`);
    inputRef.current?.focus();
  };
  const focusResult = (i: number): void => {
    setFocused(i);
    listRef.current?.querySelector<HTMLElement>(`[data-search-idx="${i}"]`)?.focus();
  };
  const onListKey = (e: KeyboardEvent): void => {
    if (e.key === "ArrowUp" && focused === 0) { e.preventDefault(); inputRef.current?.focus(); return; }
    const count = listRef.current?.querySelectorAll("[data-search-idx]").length ?? 0;
    const next = moveRovingIndex(Math.min(focused, count - 1), count, e.key, "vertical");
    if (next === null) return;
    e.preventDefault();
    focusResult(next);
  };
  let idx = -1;
  /** What every row of the list needs to be one stop for the keyboard. */
  const stop = (): { "data-search-idx": number; tabIndex: number; onFocus: () => void } => {
    const i = ++idx;
    return { "data-search-idx": i, tabIndex: i === focused ? 0 : -1, onFocus: () => setFocused(i) };
  };

  return (
    <div className="search-panel">
      <div className="search-box">
        <div className="search-line">
          <div className="search-field">
            <Icon name="search" />
            <Input id="search-input" ref={inputRef} className="search-input" type="text" role="searchbox" value={query}
              aria-label="Search inside notes" placeholder="Search inside notes" dir="auto" spellCheck={false}
              aria-invalid={searchError ? true : undefined} aria-describedby={searchError ? "search-err" : undefined}
              onChange={(e) => p.onQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || searching || notes.length === 0) return;
                if (e.key === "ArrowDown") { e.preventDefault(); focusResult(0); }
                else if (e.key === "Enter") { e.preventDefault(); p.onOpen(notes[0]!.relativePath, notes[0]!.hits[0]?.line); }
              }} />
            {query && <IconButton label="Clear" title="Clear" onClick={() => { p.onQuery(""); inputRef.current?.focus(); }}><Icon name="x" /></IconButton>}
          </div>
          <IconButton label="Filters" title="Filters" className={filters || narrowed ? "is-on" : ""} aria-expanded={filters} aria-controls="search-filters"
            onClick={() => setFilters((v) => !v)}><Icon name="sliders" /></IconButton>
        </div>
        {searchError && <p id="search-err" className="search-err" role="alert">{searchError}</p>}
        {filters && (
          <div id="search-filters" className="search-filters">
            <div className="search-chips" role="group" aria-label="Add a filter">
              {SEARCH_FILTERS.map((f) => (
                <button key={f.label} type="button" className="search-chip" title={f.insert} onClick={() => addFilter(f.insert)}>{f.label}</button>
              ))}
            </div>
            <p className="search-tip">Put words in <code>&quot;quotes&quot;</code> to find them exactly, or a <code>-</code> before a word to leave it out.</p>
            <Checkbox label="Match case" checked={p.matchCase} onChange={(e) => p.onMatchCase(e.target.checked)} />
            <label className="search-context">Nearby lines to show
              <Select value={String(p.context)} onChange={(e) => p.onContext(Number(e.target.value))}>
                {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </label>
          </div>
        )}
      </div>

      {!searching && !searchError && p.notice && <p className="search-note" role="note">{p.notice}</p>}

      {idle && <p className="search-empty">Type a word, or open Filters to look in one folder, tag or kind of task.</p>}

      {searching && !idle && notes.length === 0 && (
        <div className="search-skeleton" role="status" aria-label="Searching">
          {[0, 1, 2, 3].map((i) => <div key={i} className="sk-row"><span className="sk" /><span className="sk short" /></div>)}
        </div>
      )}

      {!searching && !idle && !searchError && notes.length === 0 && (
        <div className="search-empty" role="status">
          <b>No matches</b>
          <p>Try fewer words{p.matchCase ? ", or turn off Match case" : ""}.</p>
        </div>
      )}

      {!idle && notes.length > 0 && (
        <>
          <p className="search-count" role="status">{plural(totalHits, "match", "matches")} in {plural(notes.length, "note", "notes")}{notes.length > 1 ? ", best first" : ""}</p>
          <div className="search-results" ref={listRef} onKeyDown={onListKey}>
            {notes.slice(0, shown).map((note) => {
              const folder = parentDir(note.relativePath);
              const hits = whole.has(note.relativePath) ? note.hits : note.hits.slice(0, HITS_PER_NOTE);
              const more = note.hits.length - hits.length;
              return (
                <section key={note.relativePath} className="sres-note" aria-label={note.title}>
                  <button type="button" className="sres-head" {...stop()} onClick={() => p.onOpen(note.relativePath)} title={displayPath(note.relativePath)}>
                    <b dir="auto"><Marked text={note.title} re={re} /></b>
                    {folder && <span className="sres-folder">{folder}</span>}
                    {note.total > 0 && <span className="sres-count" aria-label={plural(note.total, "match", "matches")}>{note.total}</span>}
                  </button>
                  {hits.map((h) => (
                    <button type="button" key={h.line} className="sres-hit" {...stop()} onClick={() => p.onOpen(note.relativePath, h.line)}>
                      {h.before.map((t, i) => t.trim() && <span key={`b${i}`} className="sres-ctx" dir="auto">{matchSnippet(t, null)}</span>)}
                      <span className="sres-line" dir="auto"><Marked text={matchSnippet(h.text, re)} re={re} /></span>
                      {h.after.map((t, i) => t.trim() && <span key={`a${i}`} className="sres-ctx" dir="auto">{matchSnippet(t, null)}</span>)}
                    </button>
                  ))}
                  {more > 0 && (
                    <button type="button" className="sres-more" {...stop()} onClick={() => setWhole((s) => new Set(s).add(note.relativePath))}>{more.toLocaleString()} more in this note</button>
                  )}
                </section>
              );
            })}
            {notes.length > shown && (
              <Button size="sm" className="search-more" {...stop()} onClick={() => setShown((n) => n + NOTES_PER_PAGE)}>Show {Math.min(NOTES_PER_PAGE, notes.length - shown)} more notes</Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function useDebouncedValue<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setV(value), ms);
    return () => {
      if (t.current) clearTimeout(t.current);
    };
  }, [value, ms]);
  return v;
}
