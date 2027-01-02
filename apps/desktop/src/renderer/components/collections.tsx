/** Collections: a search kept under a name and shown as a table or a list.
 * They travel with the workspace as files in `.takenotes/collections`. */
import { useMemo, useRef, useState, type JSX } from "react";
import { Button, EmptyState, IconButton, Input, Menu, Notice, Segment, Select, Skeleton, type MenuItemDef } from "@takenotes/ui/dom";
import { evaluateCollectionView } from "@takenotes/core/collections/evaluate";
import { COLLECTIONS_DIR, collectionFileName, type CollectionView, type CollectionViewKind } from "@takenotes/core/collections/store";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import type { CollectionsApi } from "../hooks/use-collections";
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

export function CollectionsPage({ collections, entries, today, onOpen, runSearch }: {
  collections: CollectionsApi;
  entries: DocumentIndexEntry[];
  today: string;
  onOpen: (rel: string) => void;
  runSearch: (query: string) => void;
}): JSX.Element {
  const [picked, setPicked] = usePageMemory<string | null>("collections.current", null);
  const [viewName, setViewName] = usePageMemory<string | null>("collections.view", null);
  const [naming, setNaming] = useState<"collection" | CollectionViewKind | null>(null);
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

  const create = (name: string | null): void => {
    setNaming(null);
    if (!name) return;
    setViewName(null);
    setPicked(`${COLLECTIONS_DIR}/${collectionFileName(name)}`);
    void collections.createCollection(name);
  };
  if (!active || !view) {
    return (
      <PageShell title="Collections">
        <EmptyState className="page-empty" title="No collections yet" description="A collection keeps a search as a list or a table."
          actions={naming === "collection" ? <NameField label="Name of the new collection" onDone={create} />
            : <Button variant="primary" onClick={() => setNaming("collection")}><Icon name="plus" /> New collection</Button>} />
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
    { id: "list", label: "Add a list view", icon: "list" },
    { id: "table", label: "Add a table view", icon: "table" },
    { id: "line", label: "", separator: true },
    ...(views.length > 1 ? [{ id: "view", label: `Delete the view “${view.name}”`, icon: "trash" as const, danger: true }] : []),
    { id: "all", label: "Delete collection", icon: "trash", danger: true },
  ];
  const choose = (id: string): void => {
    if (id === "list" || id === "table") setNaming(id);
    else if (id === "view") { setViewName(null); void collections.removeView(active.file, view.name); }
    else if (id === "all") void collections.deleteCollection(active.file);
  };

  return (
    <PageShell title="Collections" kind="fill">
      <SplitPage label="Collections" rows={rows} current={active.file} onPick={(id) => { setPicked(id); setViewName(null); setNaming(null); }}
        foot={<div className="split-foot">{naming === "collection" ? <NameField label="Name of the new collection" onDone={create} />
          : <Button variant="ghost" size="sm" onClick={() => setNaming("collection")}><Icon name="plus" /> New collection</Button>}</div>}>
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
        {!query ? (
          <EmptyState className="page-empty" title="This collection has no search yet"
            description={<>takenotes can’t set it here yet. Add a line such as <code>query: tag:project</code> to <code>{active.file}</code>.</>} />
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
