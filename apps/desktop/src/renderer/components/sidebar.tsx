import { useRef, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import { EmptyState, IconButton } from "@takenotes/ui/dom";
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
import { FileTree } from "./tree";
import { fileName, parentDir, type CtxMenu } from "./types";

/** The column beside the rail: Files, Search, Recent or Favourites, and the handle that resizes it. */
export function Sidebar({
  view, workspace, width: sidebarWidth, onWidth: setSidebarWidth, docs: docsApi, tree: treeApi, search: searchApi,
  favorites: favoritesApi, recents, healthError, indexNotice, folderCounts, favFilesLower, favDirsLower,
  searchFocus, onSearchFocused, collapsed: paneCollapsed, onToggleCollapse: togglePaneCollapse, shortcut: sc,
  executeCommand, toast, setMenu, setView, setSidebarOpen, showFileMenu, hoverFilePreview, clearHover, gotoLine,
  importNoteFiles, importAttachmentFiles,
}: {
  view: SidebarView;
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
  collapsed: Record<SidebarView, boolean>;
  onToggleCollapse: (v: SidebarView) => void;
  shortcut: (id: CommandId) => string;
  executeCommand: (id: CommandId) => void;
  toast: Notify["toast"];
  setMenu: (menu: CtxMenu) => void;
  setView: (v: SidebarView) => void;
  setSidebarOpen: (open: boolean) => void;
  showFileMenu: (e: ReactMouseEvent, entry: DirectoryEntry) => void;
  hoverFilePreview: (rel: string, x: number, y: number) => void;
  clearHover: () => void;
  gotoLine: (line: number) => void;
  importNoteFiles: (files: File[], dir: string) => Promise<string[]>;
  importAttachmentFiles: (files: File[], notePath: string) => Promise<string[]>;
}): JSX.Element {
  const dragResize = useRef<{ startX: number; startW: number } | null>(null);
  return (
      <>
        <aside className="sidebar" style={{ width: Math.min(360, Math.max(200, sidebarWidth)) }} aria-label="Sidebar">
          <div className="sidebar-head">
            <h2 className="sidebar-title" title={view === "files" ? workspace.displayName : undefined}>{VIEW_TITLES[view]}</h2>
            <div className="sidebar-actions">
              {view === "files" ? (
                <>
                  <IconButton label="Sort" title="Sort files" onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    const cur = treeApi.sort;
                    const pick = (key: "name" | "modified" | "created", dir: "asc" | "desc"): void => treeApi.setSort({ key, dir });
                    setMenu({ x: r.left, y: r.bottom + 4, items: [
                      { label: `${cur.key === "name" ? "✓ " : ""}Name`, run: () => pick("name", "asc") },
                      { label: `${cur.key === "modified" ? "✓ " : ""}Modified`, run: () => pick("modified", "desc") },
                      { label: `${cur.key === "created" ? "✓ " : ""}Created`, run: () => pick("created", "desc") },
                    ] });
                  }}><Icon name="sort" /></IconButton>
                  <IconButton title={`New note (${sc("note.new")})`} label="New note" onClick={() => executeCommand("note.new")}><Icon name="plus" /></IconButton>
                  <IconButton title="New folder" label="New folder" onClick={() => treeApi.beginCreate(treeApi.preferredNewNoteDir(), true)}><Icon name="folderPlus" /></IconButton>
                </>
              ) : (
                <IconButton label={paneCollapsed[view] ? "Expand pane" : "Collapse pane"} onClick={() => togglePaneCollapse(view)}>
                  <Icon name={paneCollapsed[view] ? "chevronRight" : "chevronDown"} />
                </IconButton>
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
            {paneCollapsed[view] ? (
              <div className="panel-title">{VIEW_TITLES[view]} (collapsed)</div>
            ) : view === "files" ? (
              <>
                {treeApi.creating && (
                  <div className="tree-row">
                    <input
                      className="rename-input"
                      autoFocus
                      placeholder={treeApi.creating.folder ? "folder-name" : "note-name"}
                      value={treeApi.createName}
                      aria-label={treeApi.creating.folder ? "New folder name" : "New note name"}
                      onChange={(e) => treeApi.setCreateName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void treeApi.commitCreate();
                        else if (e.key === "Escape") treeApi.cancelCreate();
                        e.stopPropagation();
                      }}
                      onBlur={() => { if (treeApi.createName.trim()) void treeApi.commitCreate(); else treeApi.cancelCreate(); }}
                    />
                  </div>
                )}
                {treeApi.sidebarLoading ? (
                  <div className="panel-title">Opening…</div>
                ) : healthError ? (
                  <div style={{ padding: 12 }}>
                    <p style={{ fontSize: 13, color: "var(--text2)" }}>Couldn&apos;t list this workspace.</p>
                    <p className="inline-error">{healthError}</p>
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
                      if (en.fileClass === "markdown" || en.fileClass === "text" || isCanvasPath(en.relativePath)) { void docsApi.openFile(en.relativePath).then(() => void treeApi.reveal(en.relativePath)); }
                      else toast("Only notes, text and canvas files open here.");
                    }}
                    onSelect={(rel) => treeApi.select(rel)}
                    onContext={showFileMenu}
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
                onPin={(q) => { void favoritesApi.addEntry(favoritesApi.doc.groups[0]?.name ?? "default", { type: "search", target: q }); toast("Search saved to Favourites."); }}
                onOpen={(rel, line) => {
                  void docsApi.openFile(rel).then(() => {
                    void treeApi.reveal(rel);
                    if (line) window.setTimeout(() => gotoLine(line), 60);
                  });
                }}
              />
            ) : view === "recent" ? (
              <div role="list" aria-label="Recent notes">
                {(() => {
                  const known = new Set(treeApi.allFiles.map((f) => f.relativePath));
                  const rows = recents.filter((r) => known.has(r));
                  return rows.length === 0 ? (
                    <EmptyState title="Nothing opened yet" description="Notes you open show up here." />
                  ) : rows.map((rel) => (
                    <button key={rel} role="listitem" className="tree-row recent-row" onClick={() => void docsApi.openFile(rel).then(() => void treeApi.reveal(rel))}>
                      <span className="label">{fileName(rel).replace(/\.md$/i, "")}</span>
                      {parentDir(rel) && <span className="count">{parentDir(rel)}</span>}
                    </button>
                  ));
                })()}
              </div>
            ) : (
              <FavoritesPane
                doc={favoritesApi.doc}
                favorites={favoritesApi}
                files={favFilesLower}
                dirs={favDirsLower}
                open={{
                  openFile: (rel) => { void docsApi.openFile(rel).then(() => void treeApi.reveal(rel)); },
                  revealDir: (rel) => {
                    setView("files");
                    setSidebarOpen(true);
                    if (!treeApi.tree.expanded.has(rel)) void treeApi.toggleDir(rel);
                    treeApi.select(rel);
                  },
                  runSearch: (query) => { setView("search"); setSidebarOpen(true); searchApi.setQuery(query); },
                }}
                openAnchor={(rel, frag, isBlock) => {
                  void (async () => {
                    await docsApi.openFile(rel);
                    await treeApi.reveal(rel);
                    const bridge = getBridge();
                                    if (!bridge) return;
                    const read = await bridge.file.read(workspace.workspaceId, rel);
                    if (!read.ok) return;
                    const line = isBlock
                      ? lineForBlockId(read.result.content, frag)
                      : lineForHeadingFragment(read.result.content, frag);
                    if (line) gotoLine(line);
                  })();
                }}
              />
            )}
          </div>
          <div className="sidebar-foot">
            <span>{treeApi.allFiles.length.toLocaleString()} {treeApi.allFiles.length === 1 ? "note" : "notes"}</span>
            <span className="muted">{workspace.displayName}</span>
          </div>
        </aside>
        <div
          className="resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          onMouseDown={(e) => {
            dragResize.current = { startX: e.clientX, startW: sidebarWidth };
            const onMove = (ev: MouseEvent): void => {
              if (!dragResize.current) return;
              setSidebarWidth(Math.min(360, Math.max(200, dragResize.current.startW + ev.clientX - dragResize.current.startX)));
            };
            const onUp = (): void => {
              dragResize.current = null;
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          }}
          onDoubleClick={() => setSidebarWidth(256)}
        />
      </>
  );
}
