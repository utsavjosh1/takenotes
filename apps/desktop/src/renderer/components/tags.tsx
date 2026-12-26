import { useMemo, type JSX } from "react";
import { Button, EmptyState, Segment, Select } from "@takenotes/ui/dom";
import {
  aggregateTags, buildTagTree, sortTagCounts, tagSearchQuery, type TagSort, type TagTreeNode,
} from "@takenotes/core/tags/tree";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import { usePageMemory } from "../hooks/use-page-memory";
import { Icon } from "./icons";
import { PageShell } from "./pages";
import { NoteList, SplitPage, type NameRow } from "./split-page";

function treeRows(nodes: TagTreeNode[], sort: TagSort, depth = 0): NameRow[] {
  const inOrder = sort === "frequency" ? [...nodes].sort((a, b) => b.total - a.total || (a.name < b.name ? -1 : 1)) : nodes;
  return inOrder.flatMap((n) => [
    { id: n.full, label: depth === 0 ? `#${n.name}` : n.name, count: n.total, depth },
    ...treeRows(n.children, sort, depth + 1),
  ]);
}

/** Every tag, and the notes that carry the chosen one or a tag under it. */
export function TagsPage({ entries, today, onOpen, runSearch, onNewNote }: {
  entries: DocumentIndexEntry[];
  today: string;
  onOpen: (rel: string) => void;
  runSearch: (query: string) => void;
  onNewNote: () => void;
}): JSX.Element {
  const [mode, setMode] = usePageMemory<"tree" | "flat">("tags.mode", "tree");
  const [sort, setSort] = usePageMemory<TagSort>("tags.sort", "name");
  const [picked, setPicked] = usePageMemory<string | null>("tags.current", null);
  const rows = useMemo(() => {
    const counts = sortTagCounts(aggregateTags(entries), sort);
    return mode === "tree" ? treeRows(buildTagTree(counts), sort) : counts.map((t) => ({ id: t.tag, label: `#${t.tag}`, count: t.files }));
  }, [entries, sort, mode]);
  const tag = rows.some((r) => r.id === picked) ? picked : rows[0]?.id ?? null;
  // The tree counts the tags underneath, the flat list only the tag itself.
  const notes = useMemo(() => entries
    .filter((e) => e.tags.some((t) => t === tag || (mode === "tree" && t.startsWith(`${tag}/`))))
    .sort((a, b) => b.revision.mtimeMs - a.revision.mtimeMs || (a.relativePath < b.relativePath ? -1 : 1)), [entries, tag, mode]);

  // So that searching finds the same notes as this page shows.
  const mine = tag === null ? [] : [...new Set(notes.flatMap((e) => e.tags))].filter((t) => t === tag || (mode === "tree" && t.startsWith(`${tag}/`))).sort();

  if (tag === null) {
    return (
      <PageShell title="Tags">
        <EmptyState className="page-empty" title="No tags yet" description="Type # and a word in any note. The tag shows up here."
          actions={<Button variant="primary" onClick={onNewNote}><Icon name="plus" /> New note</Button>} />
      </PageShell>
    );
  }
  return (
    <PageShell title="Tags" kind="fill" actions={<>
      <Segment label="Show tags as" value={mode} onChange={setMode} options={[{ id: "tree", label: "Tree" }, { id: "flat", label: "Flat" }]} />
      <Select aria-label="Sort tags" value={sort} onChange={(e) => setSort(e.target.value as TagSort)}>
        <option value="name">By name</option>
        <option value="frequency">Most used first</option>
      </Select>
    </>}>
      <SplitPage label="Tags" rows={rows} current={tag} onPick={setPicked}>
        <header className="split-head">
          <h2>#{tag} <small>{notes.length} {notes.length === 1 ? "note" : "notes"}</small></h2>
          <Button size="sm" onClick={() => runSearch(mine.map(tagSearchQuery).join(" OR "))}><Icon name="search" /> Search this tag</Button>
        </header>
        <NoteList id={tag} entries={notes} today={today} onOpen={onOpen} />
      </SplitPage>
    </PageShell>
  );
}
