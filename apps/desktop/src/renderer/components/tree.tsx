import { useEffect, useRef, useState, type CSSProperties, type JSX, type ReactNode } from "react";
import { IconButton } from "@takenotes/ui/dom";
import type { DirectoryEntry } from "@takenotes/contracts/ipc";
import { nameProblem, shownName, typedFileName } from "@takenotes/core/explorer/sort";
import { Icon } from "./icons";
import { isCanvasPath } from "./canvas";
import { displayPath, fileName, parentDir } from "./types";

/** Folders show at most this many rows until "Show more". */
export const FOLDER_PAGE = 200;

/** Enough pages of a folder to include the row that leads to the open note. */
function pageFor(rows: readonly DirectoryEntry[], shown: number, activePath: string | null): number {
  if (rows.length <= shown || !activePath) return shown;
  const at = rows.findIndex((r) => r.relativePath === activePath || activePath.startsWith(`${r.relativePath}/`));
  return at < shown ? shown : Math.ceil((at + 1) / FOLDER_PAGE) * FOLDER_PAGE;
}

/** Shared per-tree interaction state: multi-select, paging and drag-move. */
type TreeCtx = {
  multi: ReadonlySet<string>;
  /** The row for a new folder or note, and the folder it sits in. */
  creating: { dir: string; row: ReactNode } | null;
  shownIn: (dir: string, rows: readonly DirectoryEntry[]) => number;
  dropDir: string | null;
  onMore: (dir: string, shown: number) => void;
  onRowClick: (entry: DirectoryEntry, e: React.MouseEvent) => boolean;
  onDragStartRow: (entry: DirectoryEntry, e: React.DragEvent) => void;
  onDropOn: (dir: string, e: React.DragEvent) => void;
  setDropDir: (dir: string | null) => void;
};

export type TreeState = {
  expanded: Set<string>;
  children: Map<string, DirectoryEntry[]>;
  loading: Set<string>;
  renaming: string | null;
  selected: string | null;
};

export function FileTree({
  entries,
  tree,
  activePath,
  onToggle,
  onOpen,
  onSelect,
  onContext,
  onRenameCommit,
  onRenameCancel,
  onHoverFile,
  onHoverEnd,
  fileCounts,
  onMove,
  creating = null,
  onEmptyContext,
}: {
  entries: DirectoryEntry[];
  tree: TreeState;
  activePath: string | null;
  onToggle: (dir: string) => void;
  onOpen: (entry: DirectoryEntry) => void;
  onSelect: (rel: string | null) => void;
  /** `chosen` holds every chosen row when this row is one of them. */
  onContext: (e: React.MouseEvent, entry: DirectoryEntry, chosen: string[]) => void;
  onRenameCommit: (entry: DirectoryEntry, newName: string) => void;
  onRenameCancel: () => void;
  /** Step 2 explorer hover preview (App debounces + renders the card). */
  onHoverFile?: (rel: string, x: number, y: number) => void;
  onHoverEnd?: () => void;
  /** Notes under each folder (all depths), shown quietly at the row end. */
  fileCounts?: ReadonlyMap<string, number>;
  /** Drag-move entries into a folder ("" = workspace root). */
  onMove?: (rels: string[], destDir: string) => void;
  creating?: { dir: string; row: ReactNode } | null;
  /** Right-click on the space below the rows. */
  onEmptyContext?: (e: React.MouseEvent) => void;
}): JSX.Element {
  const [multi, setMulti] = useState<ReadonlySet<string>>(new Set());
  const [limits, setLimits] = useState<ReadonlyMap<string, number>>(new Map());
  const [dropDir, setDropDir] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);
  const ctx: TreeCtx = {
    multi, dropDir, setDropDir, creating,
    shownIn: (dir, rows) => pageFor(rows, limits.get(dir) ?? FOLDER_PAGE, activePath),
    onMore: (dir, shown) => setLimits((m) => new Map(m).set(dir, shown + FOLDER_PAGE)),
    onRowClick: (entry, e) => {
      const rel = entry.relativePath;
      if (e.ctrlKey || e.metaKey) {
        setMulti((cur) => {
          const n = new Set(cur.size ? cur : tree.selected ? [tree.selected] : []);
          if (n.has(rel)) n.delete(rel); else n.add(rel);
          return n;
        });
        anchor.current = rel;
        return true;
      }
      if (e.shiftKey && anchor.current) {
        const rows = e.currentTarget.closest('[role="tree"]')?.querySelectorAll<HTMLElement>('[role="treeitem"]');
        const order = [...(rows ?? [])].map((el) => el.dataset.rel ?? "");
        const a = order.indexOf(anchor.current);
        const b = order.indexOf(rel);
        if (a >= 0 && b >= 0) { setMulti(new Set(order.slice(Math.min(a, b), Math.max(a, b) + 1))); return true; }
      }
      anchor.current = rel;
      if (multi.size) setMulti(new Set());
      return false;
    },
    onDragStartRow: (entry, e) => {
      const rels = multi.has(entry.relativePath) ? [...multi] : [entry.relativePath];
      e.dataTransfer.setData("takenotes/rel-paths", JSON.stringify(rels));
      e.dataTransfer.setData("takenotes/rel-path", entry.relativePath);
      if (entry.kind !== "directory") e.dataTransfer.setData("text/uri-list", entry.relativePath);
      e.dataTransfer.effectAllowed = "copyMove";
    },
    onDropOn: (dir, e) => {
      setDropDir(null);
      const raw = e.dataTransfer.getData("takenotes/rel-paths");
      if (!raw || !onMove) return;
      e.preventDefault();
      e.stopPropagation();
      try { onMove(JSON.parse(raw) as string[], dir); } catch { /* malformed drag payload */ }
    },
  };
  const rootLimit = ctx.shownIn("", entries);
  // The open note is always on screen: its row scrolls into view once, when it appears.
  const treeRef = useRef<HTMLDivElement>(null);
  const toShow = useRef<string | null>(null);
  useEffect(() => { toShow.current = activePath; }, [activePath]);
  useEffect(() => {
    if (!toShow.current) return;
    const row = treeRef.current?.querySelector<HTMLElement>(`[data-rel="${CSS.escape(toShow.current)}"]`);
    if (!row) return;
    toShow.current = null;
    const box = treeRef.current!.parentElement!.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.top < box.top || r.bottom > box.bottom) row.scrollIntoView({ block: "center" });
  });
  // Step 9 roving tabindex: the selected row is the single Tab stop (or
  // the first row when nothing is selected yet) — arrows then move both
  // selection and DOM focus via onTreeKeyDown in use-file-tree.
  const tabbableRel = tree.selected ?? entries[0]?.relativePath ?? null;
  return (
    <div
      ref={treeRef} role="tree" aria-label="Files" aria-multiselectable="true"
      className={`file-tree${dropDir === "" ? " drop-target" : ""}`}
      onContextMenu={(e) => { if (!(e.target as HTMLElement).closest('[role="treeitem"], input')) onEmptyContext?.(e); }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("takenotes/rel-paths")) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDropDir(""); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropDir(null); }}
      onDrop={(e) => ctx.onDropOn("", e)}
      onDragEnd={() => setDropDir(null)}
    >
      {creating?.dir === "" && creating.row}
      {entries.slice(0, rootLimit).map((e) => (
        <TreeNode
          key={e.relativePath}
          entry={e}
          depth={0}
          tree={tree}
          tabbableRel={tabbableRel}
          activePath={activePath}
          onToggle={onToggle}
          onOpen={onOpen}
          onSelect={onSelect}
          onContext={(e, entry) => onContext(e, entry, multi.has(entry.relativePath) ? [...multi] : [entry.relativePath])}
          onRenameCommit={onRenameCommit}
          onRenameCancel={onRenameCancel}
          onHoverFile={onHoverFile}
          onHoverEnd={onHoverEnd}
          fileCounts={fileCounts}
          ctx={ctx}
        />
      ))}
      {entries.length > rootLimit && <ShowMore depth={0} hidden={entries.length - rootLimit} onClick={() => ctx.onMore("", rootLimit)} />}
      {entries.length === 0 && !creating && (
        <div className="side-note"><b>No notes yet</b><p>Notes you add show up here.</p></div>
      )}
    </div>
  );
}

function TreeNode(props: {
  entry: DirectoryEntry;
  depth: number;
  tree: TreeState;
  tabbableRel: string | null;
  activePath: string | null;
  onToggle: (dir: string) => void;
  onOpen: (entry: DirectoryEntry) => void;
  onSelect: (rel: string | null) => void;
  onContext: (e: React.MouseEvent, entry: DirectoryEntry) => void;
  onRenameCommit: (entry: DirectoryEntry, newName: string) => void;
  onRenameCancel: () => void;
  onHoverFile?: (rel: string, x: number, y: number) => void;
  onHoverEnd?: () => void;
  fileCounts?: ReadonlyMap<string, number>;
  ctx: TreeCtx;
}): JSX.Element {
  const { entry, depth, tree, ctx } = props;
  const isDir = entry.kind === "directory";
  const expanded = tree.expanded.has(entry.relativePath);
  const kids = tree.children.get(entry.relativePath) ?? [];
  const isActive = props.activePath === entry.relativePath;
  const isRenaming = tree.renaming === entry.relativePath;
  const canvas = !isDir && isCanvasPath(entry.relativePath);
  const openable = !isDir && (entry.fileClass === "markdown" || entry.fileClass === "text");
  const shown = ctx.shownIn(entry.relativePath, kids);
  // A row takes what is dropped on it: a folder itself, a note into the folder it is in.
  const dropInto = isDir ? entry.relativePath : parentDir(entry.relativePath);

  if (isRenaming) {
    return (
      <RenameRow entry={entry} depth={depth} onCommit={props.onRenameCommit} onCancel={props.onRenameCancel} />
    );
  }

  return (
    <>
      <div
        role="treeitem"
        aria-level={depth + 1}
        aria-expanded={isDir ? expanded : undefined}
        aria-selected={isActive || ctx.multi.has(entry.relativePath)}
        tabIndex={entry.relativePath === props.tabbableRel ? 0 : -1}
        data-rel={entry.relativePath}
        data-kind={entry.kind}
        className={`tree-row${isActive || ctx.multi.has(entry.relativePath) ? " selected" : ""}${!isDir && !openable && !canvas ? " non-md" : ""}${isDir && ctx.dropDir === entry.relativePath ? " drop-target" : ""}`}
        style={{ "--depth": depth } as CSSProperties}
        title={displayPath(entry.relativePath)}
        draggable
        onDragStart={(e) => ctx.onDragStartRow(entry, e)}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("takenotes/rel-paths")) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          ctx.setDropDir(dropInto);
        }}
        onDrop={(e) => ctx.onDropOn(dropInto, e)}
        onClick={(e) => {
          if (ctx.onRowClick(entry, e)) return;
          props.onSelect(entry.relativePath);
          if (isDir) props.onToggle(entry.relativePath);
          else props.onOpen(entry);
        }}
        onContextMenu={(e) => props.onContext(e, entry)}
        onMouseEnter={(e) => {
          if (!openable || isActive || e.buttons !== 0) return;
          // Beside the list, level with the row, so it never covers the rows below.
          const list = e.currentTarget.closest(".sidebar")?.getBoundingClientRect().right ?? e.clientX;
          props.onHoverFile?.(entry.relativePath, list + 8, e.currentTarget.getBoundingClientRect().top - 16);
        }}
        onMouseDown={() => props.onHoverEnd?.()}
        onMouseLeave={() => props.onHoverEnd?.()}
      >
        {isDir ? (
          <span className="chevron">
            <Icon name={expanded ? "chevronDown" : "chevronRight"} />
          </span>
        ) : (
          <span className="chevron" aria-hidden="true">{canvas && <Icon name="canvas" />}</span>
        )}
        <span className="label" dir="auto">{isDir ? entry.name : shownName(entry.name)}</span>
        {isDir && props.fileCounts?.has(entry.relativePath) && <span className="count" aria-label={`${props.fileCounts.get(entry.relativePath)} notes`}>{props.fileCounts.get(entry.relativePath)}</span>}
        <IconButton
          className="row-more"
          tabIndex={-1}
          label={`More actions for ${entry.name}`}
          onClick={(e) => {
            e.stopPropagation();
            props.onContext(e, entry);
          }}
        >
          <Icon name="more" />
        </IconButton>
      </div>
      {isDir && expanded && (
        <div role="group">
          {tree.loading.has(entry.relativePath) && (
            <div className="tree-row tree-note" style={{ "--depth": depth + 1 } as CSSProperties}>
              <span className="label">Loading…</span>
            </div>
          )}
          {ctx.creating?.dir === entry.relativePath && ctx.creating.row}
          {kids.slice(0, shown).map((k) => (
            <TreeNode
              key={k.relativePath}
              entry={k}
              depth={depth + 1}
              tree={tree}
              tabbableRel={props.tabbableRel}
              activePath={props.activePath}
              onToggle={props.onToggle}
              onOpen={props.onOpen}
              onSelect={props.onSelect}
              onContext={props.onContext}
              onRenameCommit={props.onRenameCommit}
              onRenameCancel={props.onRenameCancel}
              onHoverFile={props.onHoverFile}
              onHoverEnd={props.onHoverEnd}
              fileCounts={props.fileCounts}
              ctx={ctx}
            />
          ))}
          {kids.length > shown && (
            <ShowMore depth={depth + 1} hidden={kids.length - shown} onClick={() => ctx.onMore(entry.relativePath, shown)} />
          )}
          {!tree.loading.has(entry.relativePath) && kids.length === 0 && ctx.creating?.dir !== entry.relativePath && (
            <div className="tree-row tree-note" style={{ "--depth": depth + 1 } as CSSProperties}>
              <span className="label">Empty folder</span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function ShowMore({ depth, hidden, onClick }: { depth: number; hidden: number; onClick: () => void }): JSX.Element {
  return (
    <button type="button" className="tree-row tree-more" style={{ "--depth": depth } as CSSProperties} onClick={onClick}>
      <span className="label">Show more ({hidden})</span>
    </button>
  );
}

/** A name typed in the list, for a new entry or a new name. Leaving the field keeps a good name. */
export function NameRow({ depth, value, label, placeholder, error, onChange, onCommit, onCancel }: {
  depth: number;
  value: string;
  label: string;
  placeholder?: string;
  error: string | null;
  onChange: (v: string) => void;
  onCommit: (from: "key" | "leave") => void;
  onCancel: () => void;
}): JSX.Element {
  return (
    <>
      <div className="tree-row name-row" style={{ "--depth": depth } as CSSProperties}>
        <span className="chevron" aria-hidden="true" />
        <input
          className="rename-input"
          dir="auto"
          autoFocus
          value={value}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "name-row-error" : undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // Enter also ends a word in Japanese and Chinese typing.
            if (e.key === "Enter" && !e.nativeEvent.isComposing) onCommit("key");
            else if (e.key === "Escape") onCancel();
            e.stopPropagation();
          }}
          onBlur={() => onCommit("leave")}
          onClick={(e) => e.stopPropagation()}
          onFocus={(e) => e.target.select()}
        />
      </div>
      {error && <div id="name-row-error" className="rename-error" role="alert">{error}</div>}
    </>
  );
}

export function RenameRow({
  entry,
  depth,
  onCommit,
  onCancel,
}: {
  entry: DirectoryEntry;
  depth: number;
  onCommit: (entry: DirectoryEntry, newName: string) => void;
  onCancel: () => void;
}): JSX.Element {
  const before = entry.kind === "directory" ? entry.name : shownName(entry.name);
  const [value, setValue] = useState(before);
  const [error, setError] = useState<string | null>(null);
  // Enter saves the name, and then the field loses the focus: one rename, not two.
  const done = useRef(false);
  const commit = (from: "key" | "leave"): void => {
    if (done.current) return;
    const problem = nameProblem(value);
    if (problem && from === "key") { setError(problem); return; }
    done.current = true;
    const name = entry.kind === "directory" ? value.trim() : typedFileName(entry.name, value);
    // Leaving the field with a name that can't be used keeps the old one.
    if (problem || name === entry.name) onCancel();
    else onCommit(entry, name);
  };
  return (
    <NameRow
      depth={depth} value={value} label={`New name for ${fileName(entry.relativePath)}`} error={error}
      onChange={(v) => { setValue(v); setError(null); }}
      onCommit={commit}
      onCancel={() => { done.current = true; onCancel(); }}
    />
  );
}
