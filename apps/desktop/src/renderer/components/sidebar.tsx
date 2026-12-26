import { layout } from "@takenotes/ui";
import { useEffect, useState, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import { Button, IconButton } from "@takenotes/ui/dom";
import type { DirectoryEntry, WorkspaceInfo } from "@takenotes/contracts/ipc";
import type { CommandId } from "@takenotes/core/commands/registry";
import { lineForBlockId, lineForHeadingFragment } from "@takenotes/core/outline/extract";
import { getBridge } from "../bridge";
import type { DocumentsApi } from "../hooks/use-documents";
import type { FavoritesApi } from "../hooks/use-favorites";
import type { FileTreeApi } from "../hooks/use-file-tree";
import { NOTE_FILE_RE } from "../hooks/use-file-import";
import type { Notify } from "../hooks/use-notify";
import type { SearchApi } from "../hooks/use-search";
import { isCanvasPath } from "./canvas";
import { VIEW_TITLES, type SidebarView } from "./chrome";
import { FavoritesPane } from "./favorites";
import { Icon } from "./icons";
import { SearchPanel } from "./search";
import { FileTree, NameRow } from "./tree";
import type { CtxMenu } from "./types";

const MIN_WIDTH = 200;
const MAX_WIDTH = 360;
const fit = (px: number): number => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(px)));

/** The edge between the sidebar and the note. Drag it, or use the arrow keys; double-click sets it back. */
function ResizeEdge({ width, onWidth }: { width: number; onWidth: (px: number) => void }): JSX.Element {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={`resize-handle${dragging ? " dragging" : ""}`}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Sidebar width"
      aria-valuemin={MIN_WIDTH} aria-valuemax={MAX_WIDTH} aria-valuenow={fit(width)}
      onKeyDown={(e) => {
        const to = e.key === "ArrowLeft" ? width - 16 : e.key === "ArrowRight" ? width + 16 : e.key === "Home" ? MIN_WIDTH : e.key === "End" ? MAX_WIDTH : null;
        if (to === null) return;
        e.preventDefault();
        onWidth(fit(to));
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const el = e.currentTarget;
        const from = e.clientX;
        // The pointer is measured in screen pixels, the sidebar in app pixels.
        const zoom = Number(getComputedStyle(document.documentElement).getPropertyValue("--app-zoom")) || 1;
        el.setPointerCapture(e.pointerId);
        setDragging(true);
        const move = (ev: PointerEvent): void => onWidth(fit(width + (ev.clientX - from) / zoom));
        const stop = (): void => {
          setDragging(false);
          el.removeEventListener("pointermove", move);
          el.removeEventListener("lostpointercapture", stop);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("lostpointercapture", stop);
      }}
      onDoubleClick={() => onWidth(layout.sb)}
    />
  );
}

/** The column beside the rail: Files, Search or Favourites, and the handle that resizes it. */
export function Sidebar({
  view, sliding, workspace, width: sidebarWidth, onWidth: setSidebarWidth, docs: docsApi, tree: treeApi, search: searchApi,
  favorites: favoritesApi, recents, healthError, indexNotice, folderCounts, favFilesLower, favDirsLower,
  searchFocus, onSearchFocused, shortcut: sc, onReadAgain,
  executeCommand, toast, setMenu, showView, onOpenNote, showFileMenu, showSidebarMenu, hoverFilePreview, clearHover,
  importNoteFiles, importAttachmentFiles,
}: {
  view: SidebarView;
  /** Slides over the note from the rail, in a narrow window. */
  sliding: boolean;
  workspace: WorkspaceInfo;
  width: number;
  onWidth: (px: number) => void;
  docs: DocumentsApi;
  tree: FileTreeApi;
  search: SearchApi;
  favorites: FavoritesApi;
  recents: string[];
  healthError: string | null;
  indexNotice: string | null;
  folderCounts: Map<string, number>;
  favFilesLower: Set<string>;
  favDirsLower: Set<string>;
  searchFocus: boolean;
  onSearchFocused: () => void;
  /** Reads the workspace again after it could not be read. */
  onReadAgain: () => void;
  shortcut: (id: CommandId) => string;
  executeCommand: (id: CommandId) => void;
  toast: Notify["toast"];
  setMenu: (menu: CtxMenu) => void;
  showView: (v: SidebarView) => void;
  onOpenNote: (rel: string, line?: number) => void;
  showFileMenu: (e: ReactMouseEvent, entry: DirectoryEntry) => void;
  showSidebarMenu: (e: ReactMouseEvent) => void;
  hoverFilePreview: (rel: string, x: number, y: number) => void;
  clearHover: () => void;
  importNoteFiles: (files: File[], dir: string) => Promise<string[]>;
  importAttachmentFiles: (files: File[], notePath: string) => Promise<string[]>;
}): JSX.Element {
  // A row that goes away under the pointer never reports the pointer leaving.
  useEffect(() => clearHover, [view, clearHover]);
  const query = searchApi.query.trim();
  const group = favoritesApi.doc.groups.find((g) => g.entries.some((x) => x.type === "search" && x.target === query));
  const saveSearch = (): void => {
    if (group) favoritesApi.removeWithUndo(group.name, group.entries.findIndex((x) => x.type === "search" && x.target === query), query);
    else {
      void favoritesApi.addEntry(favoritesApi.doc.groups[0]?.name ?? "default", { type: "search", target: query });
      toast("Search saved to Favourites.");
    }
  };
  const readError = healthError ?? treeApi.loadError;
  const { creating } = treeApi;
  return (
    <>
      <aside className={`sidebar${sliding ? " is-sliding" : ""}`} style={{ width: fit(sidebarWidth) }} aria-label={VIEW_TITLES[view]}>
        <div className="sidebar-head">
          <h2 className="sidebar-title" title={view === "files" ? workspace.displayName : undefined}>{VIEW_TITLES[view]}</h2>
          <div className="sidebar-actions">
            {view === "files" ? (
              <>
                <IconButton label="Sort" title="Sort files" aria-haspopup="menu" onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const byName = treeApi.sort.key === "name";
                  setMenu({ x: r.left, y: r.bottom + 4, items: [
                    { label: `${byName ? "✓ " : ""}Name`, run: () => treeApi.setSort({ key: "name", dir: "asc" }) },
                    { label: `${byName ? "" : "✓ "}Last changed`, run: () => treeApi.setSort({ key: "modified", dir: "desc" }) },
                  ] });
                }}><Icon name="sort" /></IconButton>
                <IconButton title={`New note (${sc("note.new")})`} label="New note" onClick={() => executeCommand("note.new")}><Icon name="plus" /></IconButton>
                <IconButton title="New folder" label="New folder" onClick={() => treeApi.beginCreate(treeApi.preferredNewNoteDir(), true)}><Icon name="folderPlus" /></IconButton>
              </>
            ) : view === "search" && query && !searchApi.searchError && (
              <IconButton label="Save this search to Favourites" title={group ? "Remove this search from Favourites" : "Save this search to Favourites"}
                className={group ? "is-on" : ""} aria-pressed={group !== undefined} onClick={saveSearch}><Icon name="star" /></IconButton>
            )}
          </div>
        </div>
        <div
          className="sidebar-body"
          onKeyDown={treeApi.onTreeKeyDown}
          onDragOver={(e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            // Sidebar drops import without insertion: notes via the
            // Step 2 copy-in, binaries per the attachment policy
            // (resolved with no active note — same-folder degrades
            // to the drop directory, subfolder nests under it).
            void (async () => {
              const files = Array.from(e.dataTransfer.files);
              const dir = treeApi.preferredNewNoteDir();
              await importNoteFiles(files.filter((f) => NOTE_FILE_RE.test(f.name)), dir);
              // A synthetic in-dir note path: same-folder lands in
              // the drop directory, subfolder nests under it.
              await importAttachmentFiles(files.filter((f) => !NOTE_FILE_RE.test(f.name)), dir ? `${dir}/_.md` : "");
            })();
          }}
        >
          {view === "files" ? (
            <>
              {treeApi.sidebarLoading ? (
                <div className="side-wait" role="status" aria-label="Reading files">
                  {[70, 54, 62, 40].map((w) => <span key={w} className="sk" style={{ width: `${w}%` }} />)}
                </div>
              ) : readError ? (
                <div className="side-note" role="alert">
                  <p>Couldn’t read this workspace.</p>
                  <Button size="sm" onClick={onReadAgain}>Try again</Button>
                  <details className="err-details"><summary>Details</summary><pre>{readError}</pre></details>
                </div>
              ) : (
                <FileTree
                  fileCounts={folderCounts}
                  onMove={(rels, dir) => void treeApi.moveEntries(rels, dir)}
                  entries={treeApi.entries}
                  tree={treeApi.tree}
                  activePath={docsApi.activeTab?.relativePath ?? null}
                  onToggle={(d) => void treeApi.toggleDir(d)}
                  onOpen={(en) => {
                    if (en.fileClass === "markdown" || en.fileClass === "text" || isCanvasPath(en.relativePath)) onOpenNote(en.relativePath);
                    else toast("Only notes, text and canvas files open here.");
                  }}
                  onSelect={(rel) => treeApi.select(rel)}
                  onContext={showFileMenu}
                  onEmptyContext={showSidebarMenu}
                  creating={creating && {
                    dir: creating.dir,
                    row: (
                      <NameRow
                        depth={creating.dir ? creating.dir.split("/").length : 0}
                        value={treeApi.createName}
                        label={creating.folder ? "Name of the new folder" : "Name of the new note"}
                        placeholder={creating.folder ? "Folder name" : "Note name"}
                        error={treeApi.createError}
                        onChange={treeApi.setCreateName}
                        onCommit={(from) => {
                          if (from === "leave" && (!treeApi.createName.trim() || treeApi.createError)) treeApi.cancelCreate();
                          else if (treeApi.createName.trim()) void treeApi.commitCreate();
                        }}
                        onCancel={treeApi.cancelCreate}
                      />
                    ),
                  }}
                  onRenameCommit={(en, n) => void treeApi.commitRename(en, n)}
                  onRenameCancel={() => treeApi.cancelRename()}
                  onHoverFile={(rel, x, y) => hoverFilePreview(rel, x, y)}
                  onHoverEnd={() => clearHover()}
                />
              )}
            </>
          ) : view === "search" ? (
            <SearchPanel
              focusRequest={searchFocus}
              onFocused={onSearchFocused}
              query={searchApi.query}
              onQuery={searchApi.setQuery}
              searching={searchApi.searching}
              searchError={searchApi.searchError}
              notes={searchApi.notes}
              matchCase={searchApi.matchCase}
              onMatchCase={searchApi.setMatchCase}
              context={searchApi.context}
              onContext={searchApi.setContext}
              notice={indexNotice}
              onOpen={onOpenNote}
            />
          ) : (
              <FavoritesPane
                doc={favoritesApi.doc}
                favorites={favoritesApi}
                files={favFilesLower}
                dirs={favDirsLower}
                open={{
                  openFile: (rel) => onOpenNote(rel),
                  revealDir: (rel) => {
                    showView("files");
                    if (!treeApi.tree.expanded.has(rel)) void treeApi.toggleDir(rel);
                    treeApi.select(rel);
                  },
                  runSearch: (query) => { showView("search"); searchApi.setQuery(query); },
                }}
                openAnchor={(rel, frag, isBlock) => {
                  void (async () => {
                    const read = await getBridge()?.file.read(workspace.workspaceId, rel);
                    const line = !read?.ok ? null : isBlock
                      ? lineForBlockId(read.result.content, frag)
                      : lineForHeadingFragment(read.result.content, frag);
                    onOpenNote(rel, line ?? undefined);
                  })();
                }}
                recents={recents}
                allFiles={treeApi.allFiles}
              />
          )}
        </div>
      </aside>
      {!sliding && <ResizeEdge width={sidebarWidth} onWidth={setSidebarWidth} />}
    </>
  );
}
