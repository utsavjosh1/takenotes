/** The Details page: every detail used at the top of notes, who uses it and
 * with what value. Renaming one changes it in every note, through App. */
import { useMemo, useRef, useState, type JSX } from "react";
import { Button, EmptyState, Input, Select } from "@takenotes/ui/dom";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import { cellDisplay } from "@takenotes/core/collections/evaluate";
import { propertySearchQuery, sortPropertySummaries, summarizeProperties, type PropertySort } from "@takenotes/core/properties/summary";
import type { PropertyRegistry } from "@takenotes/core/index/properties";
import { usePageMemory } from "../hooks/use-page-memory";
import { Icon } from "./icons";
import { PageShell } from "./pages";
import { folderOf, MoreRows, SplitPage, useParts } from "./split-page";
import { displayPath, noteName } from "./types";

export function DetailsPage({ entries, registry, onOpen, runSearch, onRename, renaming, onNewNote }: {
  entries: DocumentIndexEntry[];
  registry: PropertyRegistry;
  onOpen: (rel: string) => void;
  runSearch: (query: string) => void;
  onRename: (oldName: string, newName: string) => Promise<void>;
  renaming: boolean;
  onNewNote: () => void;
}): JSX.Element {
  const [sort, setSort] = usePageMemory<PropertySort>("details.sort", "name");
  const [picked, setPicked] = usePageMemory<string | null>("details.current", null);
  const [draft, setDraft] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const all = useMemo(() => sortPropertySummaries(summarizeProperties(entries, registry), sort), [entries, registry, sort]);
  const detail = all.find((s) => s.name === picked) ?? all[0] ?? null;
  const name = detail?.name ?? null;
  const notes = useMemo(() => (name === null ? [] : entries
    .filter((e) => Object.hasOwn(e.frontmatter ?? {}, name))
    .map((e) => ({ rel: e.relativePath, value: cellDisplay(e.frontmatter[name]) }))
    .sort((a, b) => (a.rel < b.rel ? -1 : 1))), [entries, name]);
  const [shown, more] = useParts(name);

  if (detail === null || name === null) {
    return (
      <PageShell title="Details">
        <EmptyState className="page-empty" title="No details yet" description="Details are the fields at the top of a note, such as a status or a date. The ones you add show up here."
          actions={<Button variant="primary" onClick={onNewNote}><Icon name="plus" /> New note</Button>} />
      </PageShell>
    );
  }
  // Closing the field hands the keyboard back to the button that opened it.
  const close = (): void => { setDraft(null); requestAnimationFrame(() => opener.current?.focus()); };
  const next = draft?.trim() ?? "";
  const ready = next !== "" && next !== name && !renaming;
  const rename = (): void => {
    if (!ready) return;
    void onRename(name, next).then(() => { setPicked(next); close(); });
  };
  return (
    <PageShell title="Details" kind="fill" actions={
      <Select aria-label="Sort details" value={sort} onChange={(e) => setSort(e.target.value as PropertySort)}>
        <option value="name">By name</option>
        <option value="frequency">Most used first</option>
      </Select>
    }>
      <SplitPage label="Details" rows={all.map((s) => ({ id: s.name, label: s.name, count: s.files }))} current={name}
        onPick={(id) => { setPicked(id); setDraft(null); }}>
        {draft === null ? (
          <header className="split-head">
            <h2>{name} <small>{detail.files} {detail.files === 1 ? "note" : "notes"}</small></h2>
            <Button ref={opener} size="sm" onClick={() => setDraft(name)}><Icon name="edit" /> Rename</Button>
            <Button size="sm" onClick={() => runSearch(propertySearchQuery(name))}><Icon name="search" /> Search this detail</Button>
          </header>
        ) : (
          <form className="split-head" onSubmit={(e) => { e.preventDefault(); rename(); }}
            onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }}>
            <Input autoFocus aria-label={`New name for ${name}`} value={draft} disabled={renaming}
              onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} />
            <Button type="submit" variant="primary" disabled={!ready}>{renaming ? "Renaming…" : `Rename in ${detail.files} ${detail.files === 1 ? "note" : "notes"}`}</Button>
            <Button variant="ghost" disabled={renaming} onClick={close}>Cancel</Button>
          </form>
        )}
        <div className="page-table"><table>
          <thead><tr><th scope="col">Note</th><th scope="col">Folder</th><th scope="col">Value</th></tr></thead>
          <tbody>
            {notes.slice(0, shown).map((n) => (
              <tr key={n.rel}>
                <td><button type="button" title={displayPath(n.rel)} onClick={() => onOpen(n.rel)}>{noteName(n.rel)}</button></td>
                <td>{folderOf(n.rel)}</td>
                <td title={n.value}>{n.value || <span className="muted">Empty</span>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <MoreRows total={notes.length} shown={shown} onMore={more} />
      </SplitPage>
    </PageShell>
  );
}
