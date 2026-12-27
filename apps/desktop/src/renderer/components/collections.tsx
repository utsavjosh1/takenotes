/** Collections: a search kept under a name and shown as a table or a list.
 * They travel with the workspace as files in `.takenotes/collections`. */
import { useDeferredValue, useMemo, useRef, useState, type JSX } from "react";
import { Button, Dialog, EmptyState, IconButton, Input, Menu, Notice, Segment, Select, Skeleton, TextField, type MenuItemDef } from "@takenotes/ui/dom";
import { evaluateCollectionView } from "@takenotes/core/collections/evaluate";
import { emptyCollectionDoc, MAX_COLLECTION_QUERY_LEN, type CollectionView, type CollectionViewKind } from "@takenotes/core/collections/store";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import { SEARCH_FILTERS } from "@takenotes/core/search/hits";
import type { CollectionDetails, CollectionsApi } from "../hooks/use-collections";
import { usePageMemory } from "../hooks/use-page-memory";
import { Icon } from "./icons";
import { PageShell } from "./pages";
import { folderOf, MoreRows, NoteList, SplitPage, useParts } from "./split-page";
import { displayPath, noteName } from "./types";

/** A name typed in place: Enter keeps it, Escape or leaving it empty does not. */
function NameField({ label, onDone }: { label: string; onDone: (name: string | null) => void }): JSX.Element {
  const [name, setName] = useState("");
  const over = useRef(false);
  const end = (value: string | null): void => { if (!over.current) { over.current = true; onDone(value); } };
  return (
    <Input autoFocus aria-label={label} placeholder="Name, then Enter" value={name} onChange={(e) => setName(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && name.trim()) end(name.trim());
        else if (e.key === "Escape") { e.stopPropagation(); end(null); }
      }}
      onBlur={() => end(null)} />
  );
}

const matching = (n: number, more: boolean): string => (more ? `More than ${n.toLocaleString()} notes match.` : n === 1 ? "1 note matches." : `${n.toLocaleString()} notes match.`);

/** The name and the search of a collection, new or not, with how many notes it finds. */
function CollectionDialog({ start, entries, onSave, onClose }: {
  start: CollectionDetails | null;
  entries: DocumentIndexEntry[];
  onSave: (details: CollectionDetails) => ReturnType<CollectionsApi["createCollection"]>;
  onClose: () => void;
}): JSX.Element {
  const [name, setName] = useState(start?.name ?? "");
  const [query, setQuery] = useState(start?.query ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const queryRef = useRef<HTMLInputElement>(null);
  const settled = useDeferredValue(query);
  const found = useMemo(() => (settled.trim() ? evaluateCollectionView(entries, emptyCollectionDoc("x", settled)) : null), [entries, settled]);
  const save = async (): Promise<void> => {
    if (busy) return;
    if (query.trim() && !evaluateCollectionView([], emptyCollectionDoc("x", query)).ok) { queryRef.current?.focus(); return; }
    setBusy(true);
    const done = await onSave({ name: name.trim(), query: query.trim() });
    setBusy(false);
    if (!done) return;
    if ("problem" in done) { setProblem(done.problem); nameRef.current?.focus(); }
    else onClose();
  };
  const onEnter = (e: React.KeyboardEvent): void => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void save(); }
  };
  return (
    <Dialog title={start ? "Edit collection" : "New collection"} onClose={onClose} closeOnBackdrop initialFocus={start && start.query === "" ? queryRef : nameRef}
      unsavedInput={name !== (start?.name ?? "") || query !== (start?.query ?? "")}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={busy} onClick={() => void save()}>{start ? "Save" : "Create"}</Button></>}>
      <div className="dialog-stack">
        <TextField ref={nameRef} label="Name" value={name} maxLength={80} dir="auto" error={problem ?? undefined}
          onChange={(e) => { setName(e.target.value); setProblem(null); }} onKeyDown={onEnter} />
        <TextField ref={queryRef} label="Shows notes that match" placeholder="A word, a tag or a filter" value={query} dir="auto" spellCheck={false} maxLength={MAX_COLLECTION_QUERY_LEN}
          error={found && !found.ok ? found.error : undefined} onChange={(e) => setQuery(e.target.value)} onKeyDown={onEnter} />
        <div className="search-chips" role="group" aria-label="Add a filter">
          {SEARCH_FILTERS.map((f) => (
            <button key={f.label} type="button" className="search-chip" title={f.insert} onClick={() => {
              setQuery((q) => `${q}${q === "" || q.endsWith(" ") ? "" : " "}${f.insert}`);
              queryRef.current?.focus();
            }}>{f.label}</button>
          ))}
        </div>
        <p className="supporting-copy" role="status">{found === null ? "It stays empty until there is a search." : found.ok ? matching(found.rows.length, found.truncated) : ""}</p>
      </div>
    </Dialog>
  );
}

export function CollectionsPage({ collections, entries, today, onOpen, runSearch }: {
  collections: CollectionsApi;
  entries: DocumentIndexEntry[];
  today: string;
  onOpen: (rel: string) => void;
  runSearch: (query: string) => void;
}): JSX.Element {
  const [picked, setPicked] = usePageMemory<string | null>("collections.current", null);
  const [viewName, setViewName] = usePageMemory<string | null>("collections.view", null);
  const [naming, setNaming] = useState<CollectionViewKind | null>(null);
  const [editing, setEditing] = useState<"new" | "this" | null>(null);
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  const { files } = collections;

  const active = files.find((f) => f.file === picked) ?? files[0] ?? null;
  const view = active ? active.doc.views.find((v) => v.name === viewName) ?? active.doc.views[0]! : null;
  const result = useMemo(() => (active && view ? evaluateCollectionView(entries, active.doc, view.name) : null), [active, view, entries]);
  const rows = useMemo(() => files.map((f) => {
    const r = evaluateCollectionView(entries, f.doc);
    return { id: f.file, label: f.doc.name, count: r.ok ? r.rows.length : 0 };
  }), [files, entries]);

  if (collections.loadError) {
    return (
      <PageShell title="Collections">
        <Notice tone="danger" title="Your collections couldn’t be read." actions={<Button size="sm" onClick={() => void collections.reload()}>Try again</Button>}>{collections.loadError}</Notice>
      </PageShell>
    );
  }
  if (collections.loading && files.length === 0) return <PageShell title="Collections"><Skeleton label="Loading collections" /></PageShell>;

  const dialog = editing && (
    <CollectionDialog start={editing === "this" && active ? active.doc : null} entries={entries} onClose={() => setEditing(null)}
      onSave={async (details) => {
        if (editing === "this" && active) return collections.editCollection(active.file, details);
        const made = await collections.createCollection(details);
        if (made && "file" in made) { setPicked(made.file); setViewName(null); }
        return made;
      }} />
  );
  if (!active || !view) {
    return (
      <PageShell title="Collections">
        <EmptyState className="page-empty" title="No collections yet" description="A collection keeps a search as a list or a table."
          actions={<Button variant="primary" onClick={() => setEditing("new")}><Icon name="plus" /> New collection</Button>} />
        {dialog}
      </PageShell>
    );
  }

  const { views, query } = active.doc;
  const addView = (kind: CollectionViewKind, name: string | null): void => {
    setNaming(null);
    if (!name) return;
    void collections.addView(active.file, { name, kind }).then(() => setViewName(name));
  };
  const items: MenuItemDef[] = [
    // A file with a mistake in it is left alone, so there is nothing to change.
    ...(active.broken ? [] : [
      { id: "edit", label: "Edit collection…", icon: "edit" },
      { id: "list", label: "Add a list view", icon: "list" },
      { id: "table", label: "Add a table view", icon: "table" },
      { id: "line", label: "", separator: true },
    ] satisfies MenuItemDef[]),
    ...(views.length > 1 ? [{ id: "view", label: `Delete the view “${view.name}”`, icon: "trash" as const, danger: true }] : []),
    { id: "all", label: "Delete collection", icon: "trash", danger: true },
  ];
  const choose = (id: string): void => {
    if (id === "edit") setEditing("this");
    else if (id === "list" || id === "table") setNaming(id);
    else if (id === "view") { setViewName(null); void collections.removeView(active.file, view.name); }
    else if (id === "all") void collections.deleteCollection(active.file);
  };

  return (
    <PageShell title="Collections" kind="fill">
      <SplitPage label="Collections" rows={rows} current={active.file} onPick={(id) => { setPicked(id); setViewName(null); setNaming(null); }}
        foot={<div className="split-foot"><Button variant="ghost" size="sm" onClick={() => setEditing("new")}><Icon name="plus" /> New collection</Button></div>}>
        <header className="split-head">
          <h2>{active.doc.name}
            {query && <button type="button" className="linklike split-query" title="Run this search" onClick={() => runSearch(query)}>{query}</button>}
          </h2>
          {naming === "list" || naming === "table"
            ? <NameField label={`Name of the new ${naming} view`} onDone={(n) => addView(naming, n)} />
            : <ViewPicker views={views} current={view.name} onPick={setViewName} />}
          <IconButton ref={more} label="More for this collection" aria-haspopup="menu" aria-expanded={menu !== null}
            onClick={(e) => setMenu(menu ? null : e.currentTarget.getBoundingClientRect())}><Icon name="more" /></IconButton>
        </header>
        {menu && <Menu items={items} anchor={menu} label={`More for ${active.doc.name}`} trigger={more} onClose={() => setMenu(null)} onSelect={choose} />}
        {active.broken ? (
          <Notice tone="warning" title="This collection can’t be read." actions={<Button size="sm" onClick={() => void collections.reload()}>Read it again</Button>}>Its file, {active.file}, has a mistake in it. takenotes leaves the file as it is.</Notice>
        ) : !query ? (
          <EmptyState className="page-empty" title="This collection has no search yet" description="It shows the notes that match a word, a tag or a filter."
            actions={<Button variant="primary" onClick={() => setEditing("this")}>Set the search</Button>} />
        ) : result === null ? null : !result.ok ? (
          <Notice tone="warning" title="This search can’t be run.">{result.error}</Notice>
        ) : result.rows.length === 0 ? (
          <EmptyState className="page-empty" title="Nothing here yet" description="No note matches this search." />
        ) : view.kind === "table" ? (
          <CollectionTable id={`${active.file}/${view.name}`} rows={result.rows} onOpen={onOpen} />
        ) : (
          <CollectionNotes id={`${active.file}/${view.name}`} rows={result.rows} entries={entries} today={today} onOpen={onOpen} />
        )}
        {result?.ok && result.truncated && <p className="hint">Only the first {result.rows.length} notes are shown.</p>}
      </SplitPage>
      {dialog}
    </PageShell>
  );
}

function ViewPicker({ views, current, onPick }: { views: CollectionView[]; current: string; onPick: (name: string) => void }): JSX.Element | null {
  if (views.length < 2) return null;
  if (views.length <= 4) return <Segment label="View" value={current} onChange={onPick} options={views.map((v) => ({ id: v.name, label: v.name }))} />;
  return <Select aria-label="View" value={current} onChange={(e) => onPick(e.target.value)}>{views.map((v) => <option key={v.name}>{v.name}</option>)}</Select>;
}

type Rows = Extract<ReturnType<typeof evaluateCollectionView>, { ok: true }>["rows"];

function CollectionTable({ id, rows, onOpen }: { id: string; rows: Rows; onOpen: (rel: string) => void }): JSX.Element {
  const [shown, more] = useParts(id);
  const columns = Object.keys(rows[0]!.cells);
  return (
    <>
      <div className="page-table"><table>
        <thead><tr><th scope="col">Note</th><th scope="col">Folder</th>{columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {rows.slice(0, shown).map((r) => (
            <tr key={r.relativePath}>
              <td><button type="button" title={displayPath(r.relativePath)} onClick={() => onOpen(r.relativePath)}>{noteName(r.relativePath)}</button></td>
              <td>{folderOf(r.relativePath)}</td>
              {columns.map((c) => <td key={c} title={r.cells[c]}>{r.cells[c]}</td>)}
            </tr>
          ))}
        </tbody>
      </table></div>
      <MoreRows total={rows.length} shown={shown} onMore={more} />
    </>
  );
}

function CollectionNotes({ id, rows, entries, today, onOpen }: { id: string; rows: Rows; entries: DocumentIndexEntry[]; today: string; onOpen: (rel: string) => void }): JSX.Element {
  const byPath = useMemo(() => new Map(entries.map((e) => [e.relativePath, e])), [entries]);
  const cells = new Map(rows.map((r) => [r.relativePath, r.cells]));
  return (
    <NoteList id={id} today={today} onOpen={onOpen} entries={rows.flatMap((r) => byPath.get(r.relativePath) ?? [])}
      detail={(e) => Object.entries(cells.get(e.relativePath) ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(" · ")} />
  );
}
