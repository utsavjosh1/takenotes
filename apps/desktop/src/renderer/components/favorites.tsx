/**
 * Favourites: one calm list over `.takenotes/favorites.yaml`, then saved searches, then the notes
 * opened lately. Drag to reorder. A target that no longer exists says "Not found" and stays until you
 * remove it. Removing a favourite never touches the note itself: it offers Undo and asks nothing.
 */
import { useEffect, useRef, useState, type JSX, type KeyboardEvent, type ReactNode } from "react";
import type { DirectoryEntry } from "@takenotes/contracts/ipc";
import { moveRovingIndex } from "@takenotes/ui";
import { Button, IconButton } from "@takenotes/ui/dom";
import { shownName } from "@takenotes/core/explorer/sort";
import { splitAnchorTarget, type FavoriteEntry, type FavoritesDoc } from "@takenotes/core/favorites/store";
import type { FavoritesApi } from "../hooks/use-favorites";
import { Icon, type IconName } from "./icons";
import { displayPath, fileName, parentDir } from "./types";

export type FavoriteOpen = {
  openFile: (rel: string) => void;
  revealDir: (rel: string) => void;
  runSearch: (query: string) => void;
};

export type FavoriteAnchorOpen = (rel: string, frag: string, isBlock: boolean) => void;

function labelOf(entry: FavoriteEntry): string {
  if (entry.alias?.trim()) return entry.alias.trim();
  if (entry.type === "search") return entry.target;
  if (entry.type === "file") return shownName(fileName(entry.target));
  if (entry.type === "folder") return fileName(entry.target);
  const split = splitAnchorTarget(entry.target);
  return split ? `${shownName(fileName(split.rel))} › ${split.frag}` : entry.target;
}

/** Unresolved when the target file/folder is absent from the workspace listing. */
export function isFavoriteResolved(entry: FavoriteEntry, filesLower: Set<string>, dirsLower: Set<string>): boolean {
  if (entry.type === "search") return true;
  if (entry.type === "file") return filesLower.has(entry.target.toLowerCase()) || dirsLower.has(entry.target.toLowerCase());
  if (entry.type === "folder") return dirsLower.has(entry.target.toLowerCase());
  const split = splitAnchorTarget(entry.target);
  if (!split) return false;
  return filesLower.has(split.rel.toLowerCase());
}

const ICONS: Record<FavoriteEntry["type"], IconName> = { file: "file", folder: "folder", search: "search", heading: "heading", block: "file" };

function kindHint(entry: FavoriteEntry): string {
  if (entry.type === "folder") return "Folder";
  if (entry.type === "heading") return "Heading";
  if (entry.type === "block") return "Part of a note";
  return entry.type === "file" ? parentDir(entry.target) : "";
}

type Placed = { entry: FavoriteEntry; group: string; index: number };

export function FavoritesPane({
  doc,
  favorites,
  files,
  dirs,
  open,
  openAnchor,
  recents,
  allFiles,
}: {
  doc: FavoritesDoc;
  favorites: FavoritesApi;
  /** Lower-cased relative paths of known files / directories. */
  files: Set<string>;
  dirs: Set<string>;
  open: FavoriteOpen;
  openAnchor?: FavoriteAnchorOpen;
  /** Notes opened lately, newest first. */
  recents: string[];
  allFiles: DirectoryEntry[];
}): JSX.Element {
  // Drag to reorder: a line shows where the row will land.
  const [drag, setDrag] = useState<{ group: string; index: number } | null>(null);
  const [drop, setDrop] = useState<{ group: string; index: number; after: boolean } | null>(null);
  // One Tab stop for the whole list; arrows, Home and End move between rows.
  const listRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(0);
  // Removing a row takes its button away; the keyboard goes to the row that takes its place.
  const removed = useRef(false);
  useEffect(() => {
    if (!removed.current) return;
    removed.current = false;
    listRef.current?.querySelector<HTMLElement>('[data-side-row][tabindex="0"]')?.focus();
  }, [doc]);

  const finishDrop = (): void => {
    if (drag && drop && drag.group === drop.group) {
      let to = drop.index + (drop.after ? 1 : 0);
      if (drag.index < to) to -= 1;
      if (to !== drag.index) void favorites.moveEntry(drag.group, drag.index, to);
    }
    setDrag(null); setDrop(null);
  };
  const openEntry = (entry: FavoriteEntry): void => {
    if (entry.type === "file") open.openFile(entry.target);
    else if (entry.type === "folder") open.revealDir(entry.target);
    else if (entry.type === "search") open.runSearch(entry.target);
    else {
      const split = splitAnchorTarget(entry.target);
      if (!split) return;
      if (openAnchor) openAnchor(split.rel, split.frag, entry.type === "block");
      else open.openFile(split.rel);
    }
  };

  const placed: Placed[] = doc.groups.flatMap((g) => g.entries.map((entry, index) => ({ entry, group: g.name, index })));
  const saved = placed.filter((x) => x.entry.type === "search");
  const known = new Set(allFiles.map((f) => f.relativePath));
  const lately = recents.filter((r) => known.has(r));

  let row = -1;
  const total = placed.length + lately.length;
  const at = Math.min(focused, Math.max(total - 1, 0));
  const stop = (): { "data-side-row": number; tabIndex: number; onFocus: () => void } => {
    const i = ++row;
    return { "data-side-row": i, tabIndex: i === at ? 0 : -1, onFocus: () => setFocused(i) };
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    const next = moveRovingIndex(at, total, e.key, "vertical");
    if (next === null) return;
    e.preventDefault();
    setFocused(next);
    listRef.current?.querySelector<HTMLElement>(`[data-side-row="${next}"]`)?.focus();
  };

  const favouriteRow = ({ entry, group, index }: Placed): JSX.Element => {
    const resolved = isFavoriteResolved(entry, files, dirs);
    const name = labelOf(entry);
    const hint = resolved ? kindHint(entry) : "Not found";
    const landing = drop?.group === group && drop.index === index ? (drop.after ? " drop-after" : " drop-before") : "";
    const props = stop();
    const inside: ReactNode = <>
      <Icon name={ICONS[entry.type]} />
      <span className="side-label" dir="auto">{name}</span>
      {hint && <span className="side-hint">{hint}</span>}
    </>;
    return (
      <div key={`${entry.type}:${entry.target}`} className={`side-row${resolved ? "" : " missing"}${landing}`} draggable
        onDragStart={(e) => { setDrag({ group, index }); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("takenotes/favorite", String(index)); }}
        onDragOver={(e) => {
          if (!drag) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          setDrop({ group, index, after: e.clientY > r.top + r.height / 2 });
        }}
        onDrop={(e) => { e.preventDefault(); finishDrop(); }}
        onDragEnd={() => { setDrag(null); setDrop(null); }}>
        {resolved
          ? <button type="button" className="side-main" {...props} onClick={() => openEntry(entry)} title={displayPath(entry.target)}>{inside}</button>
          : <span className="side-main" title={displayPath(entry.target)}>{inside}</span>}
        <IconButton label={`Remove ${name} from Favourites`} title="Remove from Favourites" className="side-remove"
          {...(resolved ? { tabIndex: props.tabIndex } : props)}
          onClick={() => { removed.current = true; favorites.removeWithUndo(group, index, name); }}><Icon name="x" /></IconButton>
      </div>
    );
  };

  if (favorites.loading) return <p className="side-note" role="status">Reading your favourites…</p>;
  return (
    <div className="side-list" ref={listRef} onKeyDown={onKeyDown}>
      {favorites.loadError ? (
        <div className="side-note" role="alert">
          <p>Couldn’t read your favourites.</p>
          <Button size="sm" onClick={() => void favorites.reload()}>Try again</Button>
          <details className="err-details"><summary>Details</summary><pre>{favorites.loadError}</pre></details>
        </div>
      ) : placed.length === 0 && (
        <div className="side-note">
          <b>No favourites yet</b>
          <p>Click the star on a note to keep it here.</p>
        </div>
      )}
      {doc.groups.map((group) => {
        const rows = placed.filter((x) => x.group === group.name && x.entry.type !== "search");
        if (rows.length === 0) return null;
        const title = group.name === "default" ? "Favourites" : group.name;
        return (
          <section key={group.name} aria-label={title}>
            {doc.groups.length > 1 && <h3 className="side-section">{title}</h3>}
            {rows.map(favouriteRow)}
          </section>
        );
      })}
      {saved.length > 0 && (
        <section aria-label="Saved searches">
          <h3 className="side-section">Saved searches</h3>
          {saved.map(favouriteRow)}
        </section>
      )}
      {lately.length > 0 && (
        <section aria-label="Recent">
          <h3 className="side-section">Recent</h3>
          {lately.map((rel) => (
            <div key={rel} className="side-row">
              <button type="button" className="side-main" {...stop()} title={displayPath(rel)} onClick={() => open.openFile(rel)}>
                <Icon name="file" />
                <span className="side-label" dir="auto">{shownName(fileName(rel))}</span>
                {parentDir(rel) && <span className="side-hint">{parentDir(rel)}</span>}
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
