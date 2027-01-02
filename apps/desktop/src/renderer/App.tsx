import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { Button, Notice } from "@takenotes/ui/dom";
import type { DirectoryEntry, WorkspaceInfo } from "@takenotes/contracts/ipc";
import type { CommandId } from "@takenotes/core/commands/registry";
import { usePlatform } from "./hooks/use-platform";
import { WelcomeScreen, readRecentServers, rememberServer, type RecentServer } from "./components/welcome";
import { CreateWorkspaceDialog, PairDialog, ServerSignInDialog } from "./components/workspace-dialogs";
import { ErrorDialog } from "@takenotes/ui/dom";
import { WorkspaceSwitcher } from "./components/ws-switcher";
import type { RecentWorkspaceInfo } from "@takenotes/contracts/ipc";
import type { PageView } from "./components/pages";
import { layout } from "@takenotes/ui";
import { captionSide } from "./shell-layout";
import { useShell } from "./hooks/use-shell";
import { TitleBar, ActivityRail, StatusBar } from "./components/chrome";
import { buildWorkspaceIndex, syncFileIndex, workspaceIndex } from "./index/workspace-index";
import { resolveCreateTarget, shownName } from "@takenotes/core/explorer/sort";
import { closeWorkspaceFlow, followUnresolvedLinkFlow, linkMentionFlow, openWorkspaceFlow, refreshWorkspaceFlow, resolveWikilinkTarget } from "./workspace-flows";
import { sessionOf } from "./panes";
import { indexedEntryToQuickOpenItem } from "@takenotes/core/commands/palette";
import { PreviewCard } from "./components/preview-card";
import { SidePanel } from "./components/side-panel";
import { ShortcutsDialog } from "./components/shortcuts-dialog";
import { aggregateTags } from "@takenotes/core/tags/tree";
import { previewExcerpt } from "@takenotes/core/outline/extract";
import { renderMarkdown } from "@takenotes/core/markdown/render";
import { ContextMenu } from "./components/overlays";
import { NoteArea } from "./components/note-area";
import { FileDetailsDialog, UnsavedDialog, type UnsavedPrompt } from "./components/note-dialogs";
import { PageBody } from "./components/page-body";
import { Sidebar } from "./components/sidebar";
import { CommandMenu } from "./components/palette";
import { MoveDialog } from "./components/move-dialog";
import { TemplatePicker } from "./components/template-picker";
import { ImportDialog } from "./components/import-dialog";
import { TaskDialog } from "./components/task-dialog";
import { isCanvasPath } from "./components/canvas";
import { loadPropertyRegistry } from "./index/property-registry";
import { renamePropertyKey } from "@takenotes/core/properties/summary";
import { dailyNotePath } from "@takenotes/core/productivity/daily";
import { templateDate } from "@takenotes/core/productivity/templates";
import { SettingsNav, SettingsPage, type SettingsTab } from "./components/settings";
import { WslDialog } from "./components/wsl-dialog";
import { UpdateDialog } from "./components/update-dialog";
import { HistoryDialog } from "./components/history-dialog";
import { useRenamePreview } from "./stores/rename-preview";
import { CompareDialog, RenamePreviewDialog } from "./components/trust-ui";
import { buildFileMenu, buildSidebarMenu, buildTabMenu, deleteLabel, type MenuOps } from "./components/menus";
import { getBridge } from "./bridge";
import { createNoteWith } from "./note-copy";
import { fileName, joinRel, noteName, parentDir, type CtxMenu } from "./components/types";
import { useSettingsStore } from "./stores/settings";
import { useIndexMeta } from "./stores/index-meta";
import { useNotify } from "./hooks/use-notify";
import { useRecents } from "./hooks/use-recents";
import { useWorkspace } from "./hooks/use-workspace";
import { useDocuments, type DocumentsApi } from "./hooks/use-documents";
import { useFileTree, type FileTreeApi } from "./hooks/use-file-tree";
import { useSearch, type SearchApi } from "./hooks/use-search";
import { useWslConnect } from "./hooks/use-wsl-connect";
import { useCollections } from "./hooks/use-collections";
import { useUpdates } from "./hooks/use-updates";
import { useCommands } from "./hooks/use-commands";
import { useFavorites } from "./hooks/use-favorites";
import { useGlobalKeyboard } from "./hooks/use-global-keyboard";
import { useHotkeys } from "./hooks/use-hotkeys";
import { useAppearance } from "./hooks/use-appearance";
import { useFileImport } from "./hooks/use-file-import";
import { useTaskWrites } from "./hooks/use-task-writes";
import { useUriActions } from "./hooks/use-uri-actions";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";

/** Body-only text for previews. `searchableText` prefixes title, aliases,
 * headings and tags before the body — slicing the known prefix keeps the
 * ~20-line excerpt budget on actual note content. */
function previewBodyText(entry: DocumentIndexEntry): string {
  const prefixLines = 1 + entry.aliases.length + entry.headings.length + entry.tags.length;
  return entry.searchableText.split("\n").slice(prefixLines).join("\n");
}

/** Composition root. Owns shell-level UI state (view, sidebar, palette,
 * menus, which dialog is open, version) and the flows between domains
 * (opening and closing a workspace). Every feature domain (documents, tree,
 * search, recovery, WSL, updates, commands) owns its state in its hook, and
 * every column of the window is its own component; App wires them together. */
/** To the text of the open note, or to the page when there is no note. */
function focusNote(): void {
  (document.querySelector<HTMLElement>(".main .cm-content") ?? document.getElementById("main-content"))?.focus();
}

export default function App(): JSX.Element {
  const platform = usePlatform();
  const hotkeys = useHotkeys(platform.platform);
  const sc = (id: CommandId): string => hotkeys.labelFor(id) || platform.shortcutLabel(id);
  const notify = useNotify();
  const { toast } = notify;
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setAll);
  const indexVersion = useIndexMeta((s) => s.version);
  const indexNotice = useIndexMeta((s) => s.notice);
  const bumpIndex = useIndexMeta((s) => s.bump);

  // Where the person is, and which panels show at this width.
  const shell = useShell(settings.zoomLevel);
  const { view, page, settingsOpen, focusMode, setSidebarOpen } = shell;
  const [sidebarWidth, setSidebarWidth] = useState(() => Number(localStorage.getItem("takenotes.sidebarWidth") ?? layout.sb) || layout.sb);
  // The window keeps the frame it started with until the next launch.
  const [frameAtLaunch] = useState(settings.frameStyle);
  const caption = platform.bridgeMissing ? "none" : captionSide(platform.platform, frameAtLaunch);
  const [palette, setPalette] = useState<{ initialQuery: string } | null>(null);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [menu, setMenu] = useState<CtxMenu>(null);
  const [dirtyPrompt, setDirtyPrompt] = useState<UnsavedPrompt | null>(null);
  // Opening Search always puts the caret in its field, so the words that
  // follow are never typed into the note. The panel clears the request.
  const [searchFocus, setSearchFocus] = useState(false);
  const openSearch = useCallback(() => {
    shell.setFocusMode(false);
    shell.showView("search");
    shell.setSidebarOpen(true);
    setSearchFocus(true);
  }, [shell.setFocusMode, shell.showView, shell.setSidebarOpen]);
  const [version, setVersion] = useState("0.0.1");
  // Local-date tick: refreshes the Today aggregate at next local midnight
  // so an app left open overnight doesn't show yesterday's tasks/Daily.
  const [todayKey, setTodayKey] = useState(() => templateDate(new Date()));
  useEffect(() => {
    const now = new Date();
    const next = new Date(now);
    next.setHours(24, 0, 0, 50);
    const ms = Math.max(1000, next.getTime() - now.getTime());
    const t = setTimeout(() => setTodayKey(templateDate(new Date())), ms);
    return () => clearTimeout(t);
  }, [todayKey]);

  const recents = useRecents();
  const refreshRecentWorkspaces = useCallback(() => {
    const bridge = getBridge();
    if (!bridge) return;
    void bridge.workspace.listRecent().then((res) => {
      if (res.ok) recents.setRecentWorkspaces(res.result);
    }).catch(() => undefined);
  }, [recents.setRecentWorkspaces]);

  // Cross-hook choreography refs: workspace open/close fan out to other
  // domains. Refs (not props) keep the domain hooks acyclic — each hook
  // owns its state, App owns the flow between them.
  const docsRef = useRef<DocumentsApi | null>(null);
  const treeRef = useRef<FileTreeApi | null>(null);
  const searchRef = useRef<SearchApi | null>(null);
  const workspaceHooks = useMemo(() => ({
    // Lifecycle choreography lives in `workspace-flows.ts` (pure logic,
    // tested in tests/renderer/workspace-flows.test.ts). Refs keep the
    // domain hooks acyclic; every load takes `ws` explicitly (C1) and
    // teardown precedes every open (H5, I-WS-3).
    onOpened: async (ws: WorkspaceInfo) => {
      if (!docsRef.current || !treeRef.current || !searchRef.current) return;
      await openWorkspaceFlow(
        {
          docs: docsRef.current,
          tree: treeRef.current,
          search: searchRef.current,
          recordWorkspace: () => undefined,
        },
        ws,
      );
      refreshRecentWorkspaces();
    },
    onClosed: () => {
      if (!docsRef.current || !treeRef.current || !searchRef.current) return;
      closeWorkspaceFlow({
        docs: docsRef.current,
        tree: treeRef.current,
        search: searchRef.current,
        recordWorkspace: () => undefined,
      });
    },
  }), [refreshRecentWorkspaces]);
  const workspaceApi = useWorkspace(notify, workspaceHooks);
  const workspace = workspaceApi.workspace;

  useEffect(() => {
    refreshRecentWorkspaces();
  }, [refreshRecentWorkspaces]);

  const docsApi = useDocuments(workspace, notify, recents);
  const treeApi = useFileTree(workspace, docsApi, notify, workspaceApi.reportHealth);
  // Single close/delete prompt on dirty; bulk/quit/crash call closeTab directly (silent preserve).
  const requestCloseTab = useCallback((key: string) => {
    const doc = docsApi.layout.docs[key];
    if (doc && doc.dirty && !doc.loadError) setDirtyPrompt({ kind: "tab", key, rel: doc.relativePath });
    else docsApi.closeTab(key);
  }, [docsApi]);
  const requestRemoveEntry = useCallback((entry: DirectoryEntry) => {
    const ws = workspaceApi.workspace;
    if (!ws) return;
    const dirty = Object.values(docsApi.layout.docs)
      .filter((d) => d.dirty && !d.loadError && (d.relativePath === entry.relativePath || d.relativePath.startsWith(`${entry.relativePath}/`)))
      .map((d) => ({ key: d.key, rel: d.relativePath }));
    if (dirty.length === 0) void treeApi.removeEntry(entry);
    else setDirtyPrompt({ kind: "entry", entry, dirty });
  }, [docsApi, treeApi, workspaceApi]);
  const confirmDirtySave = useCallback(async () => {
    const p = dirtyPrompt;
    if (!p) return;
    if (p.kind === "tab") {
      const saved = await docsApi.save(p.key);
      setDirtyPrompt(null);
      // Not saved: keep the note open. The notice under it says why.
      if (saved) docsApi.closeTab(p.key);
    } else {
      const saved: boolean[] = [];
      for (const d of p.dirty) saved.push(await docsApi.save(d.key));
      setDirtyPrompt(null);
      if (saved.includes(false)) { toast("Nothing was deleted, because a note could not be saved.", "error"); return; }
      void treeApi.removeEntry(p.entry);
    }
  }, [dirtyPrompt, docsApi, treeApi, toast]);
  const confirmDirtyDiscard = useCallback(() => {
    const p = dirtyPrompt;
    if (!p) return;
    if (p.kind === "tab") {
      docsApi.discardDraft(p.key);
      docsApi.closeTabWithoutPreserve(p.key);
    } else {
      for (const d of p.dirty) docsApi.discardDraft(d.key);
      void treeApi.removeEntry(p.entry);
    }
    setDirtyPrompt(null);
  }, [dirtyPrompt, docsApi, treeApi]);
  const favoritesApi = useFavorites(workspace, notify);
  const collectionsApi = useCollections(workspace, notify);
  const favFilesLower = useMemo(() => new Set(treeApi.allFiles.map((f) => f.relativePath.toLowerCase())), [treeApi.allFiles]);
  const favDirsLower = useMemo(() => {    const s = new Set<string>();
    const walk = (list: DirectoryEntry[]): void => {
      for (const e of list) {
        if (e.kind === "directory") {
          s.add(e.relativePath.toLowerCase());
          const kids = treeApi.tree.children.get(e.relativePath);
          if (kids) walk(kids);
        }
      }
    };
    walk(treeApi.entries);
    return s;
  }, [treeApi.entries, treeApi.tree.children]);

  // Step 2 Page Preview lookup: resolved target → first-20-lines excerpt
  // rendered via the shared reference renderer + full-path footer.
  // Index-backed (no IO); targets outside the index show nothing.
  // Previews use the note BODY, not searchableText (which prefixes title,
  // aliases, headings and tags and would spend the excerpt on metadata).
  const previewForTarget = useCallback((target: string): { html: string; fullPath: string } | null => {
    const ws = workspaceApi.workspace;
    if (!ws) return null;
    const rel = resolveWikilinkTarget(target, treeApi.allFiles.map((f) => f.relativePath));
    if (!rel) return null;
    const entry = workspaceIndex.get(ws.workspaceId, rel);
    if (!entry) return null;
    return { html: renderMarkdown(previewExcerpt(previewBodyText(entry))).html, fullPath: rel };
  }, [workspaceApi.workspace, treeApi.allFiles]);

  // Explorer hover preview (same lookup, 400ms hover, card in App root).
  const [hoverCard, setHoverCard] = useState<{ html: string; fullPath: string; x: number; y: number } | null>(null);
  const hoverTimer = useRef<number | null>(null);
  const clearHover = useCallback(() => {
    if (hoverTimer.current !== null) { window.clearTimeout(hoverTimer.current); hoverTimer.current = null; }
    setHoverCard(null);
  }, []);
  const hoverFilePreview = useCallback((rel: string, x: number, y: number) => {
    clearHover();
    hoverTimer.current = window.setTimeout(() => {
      hoverTimer.current = null;
      const ws = workspaceApi.workspace;
      if (!ws) return;
      const entry = workspaceIndex.get(ws.workspaceId, rel);
      if (!entry) return;
      setHoverCard({ html: renderMarkdown(previewExcerpt(previewBodyText(entry))).html, fullPath: rel, x, y });
    }, 400);
  }, [clearHover, workspaceApi.workspace]);

  const gotoLine = useCallback((line: number) => {
    window.dispatchEvent(new CustomEvent("takenotes:goto-line", { detail: line }));
  }, []);
  const searchApi = useSearch(workspace, docsApi.layout, notify, workspaceApi.reportHealth);
  docsRef.current = docsApi;
  treeRef.current = treeApi;
  searchRef.current = searchApi;

  // WSL is an opt-in Settings feature: entry points render only when the
  // platform supports WSL *and* the user enabled it. An already-open WSL
  // workspace keeps working when toggled off; only new connects hide.
  const wslFeature = platform.capabilities.wsl && settings.wslEnabled;
  const wslApi = useWslConnect(notify, (ws) => workspaceApi.openWorkspace(ws));
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("General");
  const openSettings = shell.showSettings;
  const [wsDialog, setWsDialog] = useState<null | { kind: "create" } | { kind: "server"; address: string } | { kind: "pair" }>(null);
  // A workspace made here opens on its first note, ready to write in.
  const [firstNote, setFirstNote] = useState<string | null>(null);
  useEffect(() => {
    if (!firstNote || !workspaceApi.workspace) return;
    setFirstNote(null);
    void docsApi.openFile(firstNote).then(() => window.setTimeout(focusNote, 60));
  }, [firstNote, workspaceApi.workspace, docsApi]);
  const [servers, setServers] = useState<RecentServer[]>(() => readRecentServers());
  const workspaceDialogs = (
    <>
      {workspaceApi.openError && (
        <ErrorDialog title={workspaceApi.openError.title} cause={workspaceApi.openError.cause} details={workspaceApi.openError.details}
          action={{ label: workspaceApi.openError.action, run: () => { workspaceApi.clearOpenError(); void workspaceApi.openLocal(); } }}
          onClose={workspaceApi.clearOpenError} />
      )}
      {wsDialog?.kind === "create" && (
        <CreateWorkspaceDialog existing={recents.recentWorkspaces.map((r) => ("displayName" in r ? r.displayName : r.name))}
          onClose={() => setWsDialog(null)}
          onCreate={async (name) => { const err = await workspaceApi.createWorkspace(name); if (!err) { setWsDialog(null); setFirstNote("Welcome.md"); } return err; }} />
      )}
      {wsDialog?.kind === "server" && (
        <ServerSignInDialog initialAddress={wsDialog.address} onClose={() => setWsDialog(null)}
          onSignedIn={(address) => { setServers(rememberServer(address)); setWsDialog(null); notify.toast("Signed in. The server’s editor opened in your browser."); }} />
      )}
      {wsDialog?.kind === "pair" && (
        <PairDialog onClose={() => setWsDialog(null)} onPair={(server) => setWsDialog({ kind: "server", address: server })} />
      )}
    </>
  );
  const updatesApi = useUpdates(notify, platform.capabilities.updates, shell.closeSettings);

  // One logical "refresh workspace" operation (M4): every user-facing
  // refresh entry point (menu, palette, reconnect) delegates here so tree
  // root, file enumeration, and search index stay in sync.
  const refreshWorkspace = useCallback(() => {
    void refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, workspaceApi.workspace);
  }, [workspaceApi.workspace, treeApi, searchApi]);

  useEffect(() => {
    const bridge = getBridge();
    if (!bridge || !workspace) return;
    return bridge.events.onWorkspaceChange((event) => {
      if (event.workspaceId !== workspace.workspaceId) return;
      void refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, workspace);
      if (event.relativePath) void docsApi.reconcileExternalChange(event.relativePath);
    });
  }, [workspace, treeApi, searchApi, docsApi]);

  // The side panel belongs to an open note. From a page or Settings the
  // command goes back to the note and shows it there.
  const activeDoc = docsApi.activeTab;
  const panelFits = activeDoc !== null && !activeDoc.loadError && !isCanvasPath(activeDoc.relativePath);
  const cover = settingsOpen || page !== null;
  const toggleSidePanel = useCallback(() => {
    if (!panelFits) return;
    if (cover) { shell.showNote(); shell.setPanelOpen(true); }
    else shell.setPanelOpen((v) => !v);
  }, [panelFits, cover, shell.showNote, shell.setPanelOpen]);

  // Renames the open note where its name is: the title, or its row in the
  // file list when the title is turned off in Settings.
  const renameOpenNote = useCallback(() => {
    const title = document.querySelector<HTMLTextAreaElement>(".note-title-input");
    if (title) { title.focus(); title.select(); return; }
    const rel = docsApi.activeTab?.relativePath;
    if (!rel) return;
    shell.showView("files");
    shell.setSidebarOpen(true);
    void treeApi.reveal(rel).then(() => treeApi.beginRename(rel));
  }, [docsApi, treeApi, shell.showView, shell.setSidebarOpen]);

  const deleteOpenNote = useCallback(() => {
    const rel = docsApi.activeTab?.relativePath;
    const entry = treeApi.allFiles.find((f) => f.relativePath === rel);
    if (entry) requestRemoveEntry(entry);
  }, [docsApi, treeApi.allFiles, requestRemoveEntry]);

  const commandsApi = useCommands({
    workspace,
    docs: docsApi,
    tree: treeApi,
    platform,
    wslEnabled: settings.wslEnabled,
    openLocal: () => void workspaceApi.openLocal(),
    openWslDialog: () => void wslApi.open(),
    closeWorkspace: () => void workspaceApi.closeWorkspace(),
    refreshAll: refreshWorkspace,
    checkUpdates: () => void updatesApi.check(true),
    setView: shell.showView,
    openSearch,
    setSidebarOpen,
    toggleSidePanel,
    toggleFocusMode: () => shell.setFocusMode((v) => !v),
    openSettings,
    openPalette: (q) => setPalette({ initialQuery: q }),
    openPage: shell.showPage,
    openShortcuts: () => setShortcutsOpen(true),
    requestCloseTab,
    renameNote: renameOpenNote,
    deleteNote: deleteOpenNote,
    shortcutLabel: (id) => hotkeys.labelFor(id) || platform.shortcutLabel(id),
    addActiveToFavorites: () => {
      const tab = docsApi.activeTab;
      if (!tab) return;
      const group = favoritesApi.doc.groups[0]?.name ?? "default";
      void favoritesApi.addEntry(group, { type: "file", target: tab.relativePath });
    },
  });

  // Import dialog opens via the `file.import` command (palette dispatches
  // `takenotes:open-import-dialog`). Post-import convergence rebuilds the
  // tree + index so notes/attachments/backlinks/graph/search all see the
  // new files; per-file errors already surfaced in the dialog summary.
  const [importOpen, setImportOpen] = useState(false);
  useEffect(() => {
    const onOpen = (): void => {
      if (workspaceApi.workspace) setImportOpen(true);
    };
    window.addEventListener("takenotes:open-import-dialog", onOpen);
    return () => window.removeEventListener("takenotes:open-import-dialog", onOpen);
  }, [workspaceApi.workspace]);
  const convergeImport = useCallback(async () => {
    const ws = workspaceApi.workspace;
    const bridge = getBridge();
    if (!ws || !bridge) return;
    await treeApi.refresh(ws);
    await buildWorkspaceIndex(bridge, workspaceIndex, ws);
    bumpIndex();
  }, [workspaceApi.workspace, treeApi, bumpIndex]);

  // Template picker opens via the `template.insert` command (palette,
  // menu, or keyboard all dispatch `takenotes:open-template-picker`).
  useEffect(() => {
    const onOpen = (): void => {
      if (docsApi.activeTab) setTemplatePickerOpen(true);
    };
    window.addEventListener("takenotes:open-template-picker", onOpen);
    return () => window.removeEventListener("takenotes:open-template-picker", onOpen);
  }, [docsApi.activeTab]);

  const insertTemplate = useCallback(async (templateRel: string) => {
    const ws = workspaceApi.workspace;
    const active = docsApi.activeTab;
    const bridge = getBridge();
    if (!ws || !active || !bridge) return;
    setTemplatePickerOpen(false);
    const read = await bridge.file.read(ws.workspaceId, templateRel);
    if (!read.ok) { toast(`Couldn’t read the template “${noteName(templateRel)}”.`, "error"); return; }
    const { renderNoteTemplate, templateDate, templateTime, templateTitleForPath } = await import("@takenotes/core/productivity/templates");
    const now = new Date();
    const rendered = renderNoteTemplate(read.result.content, {
      title: templateTitleForPath(active.relativePath),
      date: templateDate(now),
      time: templateTime(now),
    });
    window.dispatchEvent(new CustomEvent("takenotes:insert-template-text", { detail: rendered }));
    commandsApi.remember("template.insert");
  }, [workspaceApi.workspace, docsApi.activeTab, toast, commandsApi]);

  // New-task dialog opens via the `task.new` command (palette, menu, or
  // keyboard all dispatch `takenotes:open-task-dialog`).
  useEffect(() => {
    const onOpen = (): void => {
      if (workspaceApi.workspace) setTaskDialogOpen(true);
    };
    window.addEventListener("takenotes:open-task-dialog", onOpen);
    return () => window.removeEventListener("takenotes:open-task-dialog", onOpen);
  }, [workspaceApi.workspace]);

  const { captureTask, rescheduleTask, planTask, toggleTask } = useTaskWrites({
    workspace, docsApi, treeApi, searchApi, settings, toast, bumpIndex,
    remember: commandsApi.remember,
  });

  useGlobalKeyboard({
    paletteOpen: palette !== null || templatePickerOpen || taskDialogOpen,
    platform,
    tree: treeApi,
    docs: docsApi,
    executeCommand: commandsApi.executeCommand,
    renameOpenNote,
    removeEntry: requestRemoveEntry,
    hotkeyOverrides: hotkeys.overrides,
  });

  useAppearance({ settings, setSettings, sidebarWidth, activeTabPath: docsApi.activeTab?.relativePath, workspaceName: workspace?.displayName });

  // Mount-only: version label + silent startup update check (ADR-0006).
  // Kept separate from the theme listener above so renders (and theme
  // switches) never re-fire IPC update checks or reset dialog progress.
  useEffect(() => {
    const bridge = getBridge();
    if (bridge) void bridge.app.version().then((r) => { if (r.ok) setVersion(r.result); }).catch(() => undefined);
    // Silent startup update check (ADR-0006): main enforces the 24h cadence
    // and offline silence; an available update opens the dialog.
    void updatesApi.check(false).catch(() => undefined);
    // updatesApi.check is stable (closeSettings is memoized), so this runs once.
  }, []);

  /** What "Move to folder" is asking about, and where it was asked. */
  const [moving, setMoving] = useState<{ rels: string[]; from: "list" | "note" } | null>(null);
  const menuOps: MenuOps = useMemo(() => ({
    openFile: (rel) => void docsApi.openFile(rel),
    beginRename: (rel) => treeApi.beginRename(rel),
    removeEntry: (entry) => requestRemoveEntry(entry),
    trashEntry: (entry) => requestRemoveEntry(entry),
    beginCreate: (dir, folder) => folder ? treeApi.beginCreate(dir, true) : void treeApi.createUntitledNote(dir),
    select: (rel) => treeApi.select(rel),
    closeTab: (key) => requestCloseTab(key),
    closeTabSilent: (key) => docsApi.closeTab(key),
    togglePinnedTab: (key) => docsApi.togglePinnedTab(key),
    executeCommand: (id) => commandsApi.executeCommand(id),
    refreshAll: () => refreshWorkspace(),
    openLocal: () => void workspaceApi.openLocal(),
    copyPath: (rel) => { void notify.copyText(rel.replace(/\\/g, "/"), "Path copied."); },
    addFavorite: (entry) => {
      const group = favoritesApi.doc.groups[0]?.name ?? "default";
      void favoritesApi.addEntry(group, entry.kind === "directory"
        ? { type: "folder", target: entry.relativePath }
        : { type: "file", target: entry.relativePath });
    },
    moveToFolder: (rels) => setMoving({ rels, from: "list" }),
  }), [requestCloseTab, requestRemoveEntry, treeApi, commandsApi.executeCommand, workspaceApi, refreshWorkspace, favoritesApi]);

  const showFileMenu = useCallback((e: React.MouseEvent, entry: DirectoryEntry, chosen: string[]) => {
    e.preventDefault();
    e.stopPropagation();
    const ws = workspaceApi.workspace;
    if (!ws) return;
    setMenu(buildFileMenu(e, entry, {
      chosen,
      workspaceId: ws.workspaceId, workspaceType: ws.type, platform, shortcut: sc, ops: menuOps,
    }));
  }, [workspaceApi.workspace, platform, menuOps]);

  const showSidebarMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setMenu(buildSidebarMenu(e, { shortcut: sc, ops: menuOps }));
  }, [menuOps]);

  const showTabMenu = useCallback((key: string, e: React.MouseEvent) => {
    e.preventDefault();
    setMenu(buildTabMenu(e, key, docsApi.layout, { shortcut: sc, ops: menuOps }));
  }, [docsApi.layout, menuOps]);

  // Names are known before the notes have been read, so a large workspace can be
  // searched by name at once.
  const quickOpenFiles = useMemo(() => {
    if (!workspace) return [];
    const read = workspaceIndex.list(workspace.workspaceId);
    return read.length > 0
      ? read.map(indexedEntryToQuickOpenItem)
      : treeApi.allFiles.map((f) => ({ workspaceId: workspace.workspaceId, relativePath: f.relativePath }));
  }, [workspace?.workspaceId, indexVersion, treeApi.allFiles]);

  // Everything the pages show is read from the document index, again each time
  // it changes. `todayKey` ticks at local midnight, so Today rolls over.
  const linkGraph = useMemo(() => {
    if (!workspace) return null;
    return { edges: workspaceIndex.edges(workspace.workspaceId), entries: workspaceIndex.list(workspace.workspaceId) };
  }, [workspace?.workspaceId, indexVersion]);
  const phase3Entries = linkGraph?.entries ?? null;
  const dailyPath = dailyNotePath(todayKey);
  const { daily, recentNotes } = useMemo(() => {
    const known = new Set((phase3Entries ?? []).map((e) => e.relativePath));
    return { daily: { relativePath: dailyPath, exists: known.has(dailyPath) }, recentNotes: recents.recents.filter((r) => known.has(r)).slice(0, 5) };
  }, [phase3Entries, dailyPath, recents.recents]);
  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of treeApi.allFiles) {
      if (f.fileClass !== "markdown") continue;
      const parts = f.relativePath.split("/");
      for (let i = 1; i < parts.length; i++) {
        const dir = parts.slice(0, i).join("/");
        counts.set(dir, (counts.get(dir) ?? 0) + 1);
      }
    }
    return counts;
  }, [treeApi.allFiles]);
  const activeDocKey = docsApi.layout.activeKey;
  useEffect(() => { shell.showNote(); shell.closeSliding("note"); }, [activeDocKey]);
  // Whatever opened a note, the file list opens its folder and shows its row.
  const activePath = docsApi.activeTab?.relativePath;
  useEffect(() => { if (activePath && !treeApi.sidebarLoading) void treeApi.reveal(activePath); }, [activePath, treeApi.sidebarLoading]);
  const propertyRegistry = useMemo(
    () => (workspace ? loadPropertyRegistry(undefined, workspace.workspaceId) : {}),
    [workspace?.workspaceId],
  );
  const runSearchQuery = useCallback((query: string) => {
    shell.showView("search");
    setSidebarOpen(true);
    searchApi.setQuery(query);
  }, [searchApi, shell.showView, setSidebarOpen]);

  // Phase 3 global property rename: every note carrying `oldName` gets a
  // YAML-preserving key move (refuse-to-clobber per file), written against
  // its read revision so CONFLICT — never silent overwrite — on races.
  // Open tabs converge via the Step 0 reconcile contract.
  const [renamingProp, setRenamingProp] = useState(false);
  const renamePropertyEverywhere = useCallback(async (oldName: string, newName: string) => {
    const ws = workspaceApi.workspace;
    const bridge = getBridge();
    if (!ws || !bridge) { toast("Files can only be opened in the takenotes app.", "error"); return; }
    setRenamingProp(true);
    try {
      let renamed = 0;
      let skipped = 0;
      for (const e of workspaceIndex.list(ws.workspaceId)) {
        const fm = e.frontmatter;
        if (!fm || typeof fm !== "object" || !(oldName in (fm as Record<string, unknown>))) continue;
        const read = await bridge.file.read(ws.workspaceId, e.relativePath);
        if (!read.ok) { skipped++; continue; }
        const patched = renamePropertyKey(read.result.content, oldName, newName);
        if ("error" in patched) { skipped++; continue; }
        if (patched.content === read.result.content) continue;
        const written = await bridge.file.write({
          workspaceId: ws.workspaceId,
          relativePath: e.relativePath,
          content: patched.content,
          expectedHash: read.result.revision.hash,
          newlineStyle: read.result.newlineStyle,
          hadBom: read.result.hadBom,
        });
        if (!written.ok) { skipped++; continue; }
        workspaceIndex.upsert(ws.workspaceId, e.relativePath, patched.content, written.result);
        await docsApi.reconcileExternalChange(e.relativePath);
        renamed++;
      }
      bumpIndex();
      toast(skipped > 0
        ? `Renamed “${oldName}” to “${newName}” in ${renamed} note${renamed === 1 ? "" : "s"} (${skipped} skipped).`
        : `Renamed “${oldName}” to “${newName}” in ${renamed} note${renamed === 1 ? "" : "s"}.`);
    } finally {
      setRenamingProp(false);
    }
  }, [workspaceApi.workspace, docsApi, toast, bumpIndex]);
  /** Opens a note and leaves whatever covered it, also when the note was already open behind it.
   * `write` puts the caret in it: the person asked for this note by name. */
  const openNote = useCallback((rel: string, line?: number, write = false) => {
    void docsApi.openFile(rel).then(() => {
      shell.showNote();
      shell.closeSliding("note");
      void treeApi.reveal(rel);
      // The editor needs a moment to exist before it can move to a line.
      if (line) window.setTimeout(() => gotoLine(line), 60);
      else if (write) window.setTimeout(focusNote, 60);
    });
  }, [docsApi, treeApi, gotoLine, shell.showNote, shell.closeSliding]);

  // Step 4 follow-to-create: a link to a nonexistent note resolves its
  // creation path from the link text → creates → opens → reveals, with
  // tree/index converging after. Failures toast honestly; success is silent.
  const followLink = useCallback(async (rawTarget: string, fromPath: string) => {
    const ws = workspaceApi.workspace;
    const bridge = getBridge();
    if (!ws || !bridge) { toast("Files can only be opened in the takenotes app.", "error"); return; }
    const result = await followUnresolvedLinkFlow({
      listFiles: () => treeApi.allFiles.map((f) => f.relativePath),
      createFile: (rel) => bridge.file.create(ws.workspaceId, rel),
      writeFile: (rel, content, expectedHash) =>
        bridge.file.write({ workspaceId: ws.workspaceId, relativePath: rel, content, expectedHash, newlineStyle: "lf", hadBom: false }),
      upsertIndex: (rel, content, revision) => syncFileIndex(workspaceIndex, ws.workspaceId, rel, content, revision),
      openFile: (rel) => docsApi.openFile(rel),
      reveal: (rel) => treeApi.reveal(rel),
      refresh: async () => {
        bumpIndex();
        await refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, ws);
      },
    }, rawTarget, fromPath);
    if (result.status === "invalid") toast(`“${rawTarget}” can’t be used as a note name.`, "error");
    else if (result.status === "failed") toast(`Couldn’t create “${noteName(result.rel)}”.`, "error");
  }, [workspaceApi.workspace, treeApi, docsApi, searchApi, toast, bumpIndex]);

  useUriActions({ workspace, docsApi, docsRef, treeApi, searchApi, toast, bumpIndex, runSearchQuery, followLink, gotoLine });

  // Step 4 alias action: convert an unlinked mention into `[[Canon|Alias]]
  // (Markdown form when wikilinks are off). One occurrence per tap; open
  // tabs converge via the Step 0 reload-or-CONFLICT contract. Success is
  // silent — the panes rebuild from the refreshed index.
  const linkMention = useCallback(async (from: string, matchedText: string, target: string) => {
    const ws = workspaceApi.workspace;
    const bridge = getBridge();
    if (!ws || !bridge) { toast("Files can only be opened in the takenotes app.", "error"); return; }
    // Remember the text before and the revision after, so the toast can offer a real Undo.
    let before: { content: string; newlineStyle: "lf" | "crlf"; hadBom: boolean } | null = null;
    let afterHash = "";
    const result = await linkMentionFlow({
      readFile: async (rel) => {
        const r = await bridge.file.read(ws.workspaceId, rel);
        if (r.ok) before = { content: r.result.content, newlineStyle: r.result.newlineStyle, hadBom: r.result.hadBom };
        return r;
      },
      writeFile: async ({ rel, content, expectedHash, newlineStyle, hadBom }) => {
        const w = await bridge.file.write({ workspaceId: ws.workspaceId, relativePath: rel, content, expectedHash, newlineStyle, hadBom });
        if (w.ok) afterHash = w.result.hash;
        return w;
      },
      upsertIndex: (rel, content, revision) => syncFileIndex(workspaceIndex, ws.workspaceId, rel, content, revision),
      reconcile: (rel) => docsApi.reconcileExternalChange(rel),
      refresh: async () => {
        bumpIndex();
        await refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, ws);
      },
      linkFormat: () => settings.linkFormat,
      useWikilinks: () => settings.useWikilinks,
    }, from, matchedText, target);
    if (result.status === "conflict") toast(`“${noteName(result.rel)}” was changed somewhere else, so nothing was linked. Try again.`, "error");
    else if (result.status === "not-found") toast(`Those words are no longer in “${noteName(result.rel)}”.`, "error");
    else if (result.status === "failed") toast(`Couldn’t add the link in “${noteName(result.rel)}”.`, "error");
    else if (result.status === "linked" && before) {
      const old = before as { content: string; newlineStyle: "lf" | "crlf"; hadBom: boolean };
      toast(`Linked “${matchedText}” in ${fileName(from).replace(/\.md$/i, "")}.`, "info", {
        label: "Undo",
        run: () => {
          void (async () => {
            const w = await bridge.file.write({ workspaceId: ws.workspaceId, relativePath: from, content: old.content, expectedHash: afterHash, newlineStyle: old.newlineStyle, hadBom: old.hadBom });
            if (!w.ok) { toast(`${fileName(from)} changed since, so the link was left in place.`, "error"); return; }
            syncFileIndex(workspaceIndex, ws.workspaceId, from, old.content, w.result);
            await docsApi.reconcileExternalChange(from);
            bumpIndex();
          })();
        },
      });
    }
  }, [workspaceApi.workspace, treeApi, docsApi, searchApi, settings.linkFormat, settings.useWikilinks, toast, bumpIndex]);

  const { importNoteFiles, importAttachmentFiles, importEditorFiles } = useFileImport({ workspace, docsApi, treeApi, searchApi, settings, toast, bumpIndex });

  /* ---------- note page: "..." menu, details, plain text, focus mode ---------- */
  const [plainDocs, setPlainDocs] = useState<ReadonlySet<string>>(new Set());
  const [fileDetails, setFileDetails] = useState<string | null>(null);

  const makeCopy = useCallback(async (key: string) => {
    const ws = workspaceApi.workspace;
    const doc = docsApi.layout.docs[key];
    const bridge = getBridge();
    if (!ws || !doc || !bridge) return;
    const dir = parentDir(doc.relativePath);
    const base = fileName(doc.relativePath).replace(/\.md$/i, "");
    const taken = new Set(treeApi.allFiles.map((f) => f.relativePath.toLowerCase()));
    let n = 1;
    let target = joinRel(dir, `${base} copy.md`);
    while (taken.has(target.toLowerCase())) target = joinRel(dir, `${base} copy ${++n}.md`);
    const created = await createNoteWith(bridge, ws.workspaceId, target, doc);
    if (!created.ok) { notify.errToast(created.error, "Couldn’t make a copy"); return; }
    await refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, ws);
    await docsApi.openFile(target);
  }, [workspaceApi.workspace, docsApi, treeApi, searchApi, notify]);

  const showNoteMenu = useCallback((key: string, e: React.MouseEvent) => {
    e.preventDefault();
    const doc = docsApi.layout.docs[key];
    if (!doc) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const session = sessionOf(doc);
    const plain = plainDocs.has(session);
    const entry = treeApi.allFiles.find((f) => f.relativePath === doc.relativePath);
    const ws = workspaceApi.workspace;
    setMenu({
      x: r.right - 200, y: r.bottom + 4,
      items: [
        { label: "Find in note", shortcut: sc("editor.find"), run: () => window.dispatchEvent(new Event("takenotes:editor-find")) },
        { label: "Show file details", run: () => setFileDetails(key) },
        { label: "Rename", shortcut: "F2", run: renameOpenNote },
        { label: "Move to folder…", run: () => setMoving({ rels: [doc.relativePath], from: "note" }) },
        { label: "Make a copy", run: () => void makeCopy(key) },
        { label: "Insert from a template…", run: () => window.dispatchEvent(new Event("takenotes:open-template-picker")) },
        { label: "Version history…", run: () => void docsApi.openHistory(key) },
        { label: plain ? "Back to the page view" : "Edit as plain text", run: () => setPlainDocs((cur) => { const n = new Set(cur); if (n.has(session)) n.delete(session); else n.add(session); return n; }) },
        { label: "---", run: () => undefined },
        ...(entry && ws ? [{ label: deleteLabel(ws.type, platform.platform), danger: true, run: () => requestRemoveEntry(entry) }] : []),
      ],
    });
  }, [docsApi, plainDocs, treeApi, workspaceApi.workspace, makeCopy, renameOpenNote, requestRemoveEntry, platform.platform]);


  // Esc toggles focus mode (only the page stays). It never competes with an
  // open menu, dialog, find bar or completion list: those take Esc first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented || !workspaceApi.workspace) return;
      if (document.querySelector("dialog[open], .ui-menu, .ui-palette, .ui-popover, .cm-tooltip, .cm-panel, .fmt-bubble")) return;
      const inPage = !!(e.target as HTMLElement | null)?.closest?.(".cm-editor, .note-title-input");
      if (shell.sliding) { e.preventDefault(); shell.closeSliding(); return; }
      if (focusMode || (inPage && docsApi.activeTab)) { e.preventDefault(); shell.setFocusMode((v) => !v); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusMode, docsApi.activeTab, workspaceApi.workspace, shell.sliding, shell.closeSliding, shell.setFocusMode]);

  const validateTitle = useCallback((title: string): string | null => {
    const doc = docsApi.activeTab;
    if (!doc || title === "") return title === "" ? "Give the note a name." : null;
    if (/[<>:"/\\|?*]/.test(title)) return "Names can\u2019t contain / \\ : * ? \" < > |.";
    const dir = parentDir(doc.relativePath);
    const clash = treeApi.allFiles.some((f) => f.relativePath !== doc.relativePath && parentDir(f.relativePath) === dir && fileName(f.relativePath).replace(/\.md$/i, "").toLowerCase() === title.toLowerCase());
    return clash ? "A note with this name already exists in this folder." : null;
  }, [docsApi.activeTab, treeApi.allFiles]);

  /* ---------- render ---------- */
  // Browser-tab mode: vite serves the same bundle to Electron AND to plain
  // browsers. Only Electron injects the preload bridge, so a browser tab can
  // never open files — say exactly that and where to go instead.
  const bridgeBanner = platform.bridgeMissing && (
    <Notice className="pane-notice" tone="warning" announcement="polite" title="Opened in a browser tab — file access needs the desktop window">
      This tab has no desktop bridge (expected: browsers can&apos;t load Electron preloads). Use the desktop window opened by <kbd className="k">npm run dev</kbd> —
      not this URL. For the browser demo instead, run <kbd className="k">npm run dev:web</kbd>.
    </Notice>
  );
  const renamePending = useRenamePreview((s) => s.pending);
  const setDocsConnected = docsApi.setConnected;
  const docsHealthError = workspaceApi.healthError;
  useEffect(() => { setDocsConnected(!docsHealthError); }, [docsHealthError, setDocsConnected]);

  if (!workspace) {
    return (
      <div className="app">
        {bridgeBanner}
        <TitleBar workspace={null} caption={caption} shortcut={sc} />
        <WelcomeScreen
          recents={recents.recentWorkspaces}
          servers={servers}
          opening={workspaceApi.opening}
          wslEnabled={Boolean(wslFeature)}
          onOpenFolder={() => void workspaceApi.openLocal()}
          onOpenWsl={() => void wslApi.open()}
          onCreate={() => setWsDialog({ kind: "create" })}
          onSignIn={() => setWsDialog({ kind: "server", address: "" })}
          onOpenRecent={(id) => (id ? void workspaceApi.openRecent(id) : void workspaceApi.openLocal())}
          onOpenServer={(address) => setWsDialog({ kind: "server", address })}>
          {updatesApi.ready && (
            <div className="update-banner" role="status">
              <span>Version {updatesApi.ready} is ready.</span>
              <Button onClick={() => void updatesApi.check(true)}>See the update</Button>
            </div>
          )}
        </WelcomeScreen>
        {wslApi.dialog && <WslDialog dialog={wslApi.dialog} onDistro={(d) => void wslApi.fetchUsers(d)} onConnect={(data) => void wslApi.connect(data)} onClose={wslApi.close} onCopy={(text) => void notify.copyText(text, "Details copied.")} onPairLink={() => { wslApi.close(); setWsDialog({ kind: "pair" }); }} />}
        {workspaceDialogs}
        {updatesApi.dialog && (
          <UpdateDialog dialog={updatesApi.dialog} version={version} onClose={updatesApi.close} onDownload={() => void updatesApi.download()} onCheck={() => void updatesApi.check(true)} />
        )}
      </div>
    );
  }

  const pageBody = (v: PageView): JSX.Element => (
    <PageBody
      page={v}
      linkGraph={linkGraph}
      today={todayKey}
      daily={daily}
      recents={recentNotes}
      activePath={docsApi.activeTab?.relativePath ?? null}
      propertyRegistry={propertyRegistry}
      renamingProp={renamingProp}
      collections={collectionsApi}
      executeCommand={commandsApi.executeCommand}
      onLeavePage={shell.showNote}
      onOpen={openNote}
      onTickTask={toggleTask}
      onPlanTask={planTask}
      onMoveTask={rescheduleTask}
      onRenameProperty={renamePropertyEverywhere}
      runSearch={runSearchQuery}
    />
  );

  const healthError = workspaceApi.healthError;
  return (
    <div className="app" data-width={shell.width}>
      {/* Step 9 keyboard entry: hidden until focused, jumps past the rail
        and sidebar straight to the note surface. */}
      <a
        href="#main-content"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          focusNote();
        }}
      >{activeDoc && !cover ? "Go to the note" : "Go to the main area"}</a>
      {bridgeBanner}
      {!focusMode && (
        <TitleBar
          workspace={workspace}
          caption={caption}
          shortcut={sc}
          onQuickOpen={() => commandsApi.executeCommand("quickOpen.open")}
          onNewNote={() => commandsApi.executeCommand("note.new")}
          panelOpen={shell.panelOpen}
          onTogglePanel={panelFits && !cover ? toggleSidePanel : undefined}
          switcher={
            <WorkspaceSwitcher
              workspace={workspace}
              recents={recents.recentWorkspaces.filter((r): r is RecentWorkspaceInfo => "id" in r && typeof r.id === "string")}
              dirtyCount={Object.values(docsApi.layout.docs).filter((d) => d.dirty && !d.loadError).length}
              onOpenRecent={(id) => void workspaceApi.openRecent(id)}
              onOpenFolder={() => void workspaceApi.openLocal()}
              onCreate={() => setWsDialog({ kind: "create" })}
              onClose={() => void workspaceApi.closeWorkspace()}
              onSaveAll={async () => {
                const keys = Object.values(docsApi.layout.docs).filter((d) => d.dirty && !d.loadError).map((d) => d.key);
                const saved: boolean[] = [];
                for (const k of keys) saved.push(await docsApi.save(k));
                return !saved.includes(false);
              }}
              noteCount={treeApi.allFiles.length}
              onDiscardAll={() => { for (const d of Object.values(docsApi.layout.docs)) if (d.dirty) docsApi.discardDraft(d.key); }}
            />
          }
        />
      )}
      <div className="body">
        {!focusMode && settings.ribbonVisible && (
          <ActivityRail
            active={settingsOpen ? "settings" : page ?? view}
            shortcut={sc}
            onView={(v) => {
              // Over the note, the button that opened the sidebar also closes it.
              if (shell.sliding === "sidebar" && view === v && !cover) shell.closeSliding();
              else if (v === "search") openSearch();
              else { shell.showView(v); setSidebarOpen(true); }
            }}
            onPage={(v) => { if (page === v && !settingsOpen) shell.showNote(); else shell.showPage(v); }}
            onSettings={openSettings}
          />
        )}
        {settingsOpen && shell.width !== "narrow" && <SettingsNav tab={settingsTab} onTab={setSettingsTab} width={sidebarWidth} />}
        {!focusMode && !settingsOpen && shell.sidebarOpen && (
          <Sidebar
            view={view}
            sliding={shell.width === "narrow"}
            workspace={workspace}
            width={sidebarWidth}
            onWidth={setSidebarWidth}
            docs={docsApi}
            tree={treeApi}
            search={searchApi}
            favorites={favoritesApi}
            recents={recents.recents}
            healthError={healthError}
            indexNotice={indexNotice}
            folderCounts={folderCounts}
            favFilesLower={favFilesLower}
            favDirsLower={favDirsLower}
            searchFocus={searchFocus}
            onSearchFocused={() => setSearchFocus(false)}
            onReadAgain={refreshWorkspace}
            shortcut={sc}
            executeCommand={commandsApi.executeCommand}
            toast={toast}
            setMenu={setMenu}
            showView={shell.showView}
            onOpenNote={openNote}
            showFileMenu={showFileMenu}
            showSidebarMenu={showSidebarMenu}
            hoverFilePreview={hoverFilePreview}
            clearHover={clearHover}
            importNoteFiles={importNoteFiles}
            importAttachmentFiles={importAttachmentFiles}
          />
        )}
        <NoteArea
          workspace={workspace}
          healthError={healthError}
          docs={docsApi}
          tree={treeApi}
          favorites={favoritesApi}
          settings={settings}
          focusMode={focusMode}
          plainDocs={plainDocs}
          cover={settingsOpen
            ? <SettingsPage tab={settingsTab} onTab={setSettingsTab} compact={shell.width === "narrow"} settings={settings} onChange={setSettings} version={version}
                platform={platform} hotkeys={hotkeys} updateReady={updatesApi.ready} onCheckUpdates={() => void updatesApi.check(true)} mcp={getBridge()?.mcp}
                onCopy={(text) => void notify.copyText(text, "Command copied.")} onClose={shell.closeSettings} />
            : page ? pageBody(page) : null}
          shortcut={sc}
          onActivateTab={(k) => { shell.showNote(); docsApi.activateDocKey(k); }}
          onRefresh={() => refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, workspace)}
          onNewNote={commandsApi.newNote}
          requestCloseTab={requestCloseTab}
          showTabMenu={showTabMenu}
          showNoteMenu={showNoteMenu}
          validateTitle={validateTitle}
          importEditorFiles={importEditorFiles}
          followLink={followLink}
          previewForTarget={previewForTarget}
          setHoverCard={setHoverCard}
          clearHover={clearHover}
          copyText={notify.copyText}
          onOpenTag={(tag) => runSearchQuery(`tag:${tag}`)}
          onPageView={(session) => setPlainDocs((cur) => { const n = new Set(cur); n.delete(session); return n; })}
          onLeaveFocus={() => shell.setFocusMode(false)}
        />
        {!focusMode && shell.sliding && <div className="shell-scrim" onMouseDown={(e) => { e.preventDefault(); shell.closeSliding(); }} />}
        {!focusMode && linkGraph && shell.panelOpen && panelFits && !cover && (
          <SidePanel
            sliding={shell.width !== "wide"}
            doc={{ key: activeDoc.key, relativePath: activeDoc.relativePath, content: activeDoc.content }}
            entries={linkGraph.entries}
            edges={linkGraph.edges}
            registry={propertyRegistry}
            onClose={() => { if (shell.sliding) shell.closeSliding(); else shell.setPanelOpen(false); }}
            onGotoLine={(line) => { if (shell.sliding) shell.closeSliding("note"); gotoLine(line); }}
            onOpen={(rel) => openNote(rel)}
            onCreate={(target) => docsApi.activeTab && void followLink(target, docsApi.activeTab.relativePath)}
            onLinkIt={(from, matched, target) => void linkMention(from, matched, target)}
            onEditContent={(key, content) => docsApi.onEdit(key, content)}
            onFixAsText={(key) => { const d = docsApi.layout.docs[key]; if (d) setPlainDocs((cur) => new Set(cur).add(sessionOf(d))); }}
            onOpenDetails={() => shell.showPage("properties")}
            onPinHeading={(rel, heading) => { void favoritesApi.addEntry(favoritesApi.doc.groups[0]?.name ?? "default", { type: "heading", target: `${rel}#${heading}` }); toast("Heading added to Favourites."); }}
          />
        )}
      </div>
      {!focusMode && (
        <StatusBar
          doc={docsApi.saveState}
          savedAt={activeDoc?.savedAt ?? ""}
          connection={healthError ? "disconnected" : workspace.connection}
          indexWarning={indexNotice}
          updateVersion={updatesApi.ready}
          onReviewUpdate={() => void updatesApi.check(true)}
          note={activeDoc && !cover ? { words: isCanvasPath(activeDoc.relativePath) ? null : docsApi.words, onHistory: () => void docsApi.openHistory(activeDoc.key) } : null}
        />
      )}
      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
      {palette && (
        <CommandMenu
          initialQuery={palette.initialQuery}
          files={quickOpenFiles}
          recents={recents.recents.filter((rel) => cover || rel !== activePath)}
          commands={commandsApi.commands}
          recentCommands={commandsApi.recentCommands}
          tags={aggregateTags(phase3Entries ?? []).map((t) => ({ tag: t.tag, count: t.files }))}
          onSearch={runSearchQuery}
          onOpenTag={(tag) => runSearchQuery(`tag:${tag}`)}
          onAddTask={(text, scheduled) => captureTask({ text, ...(scheduled ? { scheduled } : {}), target: "inbox" })}
          onOpenFile={(rel) => { commandsApi.remember("quickOpen.open"); openNote(rel, undefined, true); }}
          onCreateFile={(name) => {
            commandsApi.remember("quickOpen.open");
            void (async () => {
              const ws = workspaceApi.workspace;
              const bridge = getBridge();
              if (!ws || !bridge) return;
              const target = resolveCreateTarget(name, treeApi.preferredNewNoteDir());
              if (!target.ok) { toast(target.error); return; }
              const created = await bridge.file.create(ws.workspaceId, target.rel);
              if (!created.ok) { toast(`Couldn’t create “${noteName(target.rel)}”.`, "error"); return; }
              workspaceIndex.upsert(ws.workspaceId, target.rel, "", created.result);
              bumpIndex();
              await refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, ws);
              await docsApi.openFile(target.rel);
              await treeApi.reveal(target.rel);
            })();
          }}
          onClose={() => setPalette(null)}
        />
      )}
      {shortcutsOpen && <ShortcutsDialog commands={commandsApi.commands} onClose={() => setShortcutsOpen(false)}
        onChange={() => { setShortcutsOpen(false); setSettingsTab("Hotkeys"); shell.showSettings(); }} />}
      {taskDialogOpen && workspaceApi.workspace && (
        <TaskDialog
          target={settings.taskCaptureTarget}
          onSubmit={captureTask}
          onClose={() => setTaskDialogOpen(false)}
        />
      )}
      {fileDetails && docsApi.layout.docs[fileDetails] && (
        <FileDetailsDialog doc={docsApi.layout.docs[fileDetails]!} words={docsApi.words}
          mtimeMs={treeApi.allFiles.find((x) => x.relativePath === docsApi.layout.docs[fileDetails]!.relativePath)?.mtimeMs}
          onClose={() => setFileDetails(null)} />
      )}
      {moving && workspaceApi.workspace && (
        <MoveDialog
          workspace={workspaceApi.workspace}
          rels={moving.rels}
          files={treeApi.allFiles}
          folders={treeApi.allFolders}
          updateLinks={settings.autoUpdateLinks}
          onMove={(dir) => { setMoving(null); void (moving.from === "list" ? treeApi.moveAndShow : treeApi.moveEntries)(moving.rels, dir); }}
          onClose={() => setMoving(null)}
        />
      )}
      {templatePickerOpen && workspaceApi.workspace && docsApi.activeTab && (
        <TemplatePicker
          allPaths={treeApi.allFiles.map((e) => e.relativePath)}
          templateFolder={settings.templateFolder}
          onPick={(rel) => void insertTemplate(rel)}
          onClose={() => setTemplatePickerOpen(false)}
        />
      )}
      {importOpen && workspaceApi.workspace && (
        <ImportDialog
          workspaceId={workspaceApi.workspace.workspaceId}
          attachmentLocation={settings.attachmentLocation}
          attachmentFolder={settings.attachmentFolder}
          onClose={() => setImportOpen(false)}
          onDone={() => void convergeImport()}
        />
      )}
      {renamePending && <RenamePreviewDialog from={renamePending.from} to={renamePending.to} summary={renamePending.summary} onGo={() => renamePending.resolve(true)} onCancel={() => renamePending.resolve(false)} />}
      {docsApi.compare && docsApi.layout.docs[docsApi.compare.docKey] && (
        <CompareDialog compare={docsApi.compare} name={shownName(fileName(docsApi.layout.docs[docsApi.compare.docKey]!.relativePath))}
          onKeepMine={() => { const k = docsApi.compare!.docKey; docsApi.closeCompare(); void docsApi.keepMyVersion(k); }}
          onUseOther={() => { const k = docsApi.compare!.docKey; docsApi.closeCompare(); void docsApi.reloadFromDisk(k); }}
          onClose={docsApi.closeCompare} />
      )}
      {docsApi.historyDialog && (
        <HistoryDialog
          dialog={docsApi.historyDialog}
          onClose={docsApi.closeHistory}
          onRestore={(id) => void docsApi.restoreRecoverySnapshot(id)}
          onCopy={(id) => void docsApi.copyRecoverySnapshot(id)}
          onPreview={docsApi.readSnapshot}
          onCopyToNote={(id) => void docsApi.copySnapshotToNewNote(id)}
        />
      )}
      {wslApi.dialog && <WslDialog dialog={wslApi.dialog} onDistro={(d) => void wslApi.fetchUsers(d)} onConnect={(data) => void wslApi.connect(data)} onClose={wslApi.close} onCopy={(text) => void notify.copyText(text, "Details copied.")} onPairLink={() => { wslApi.close(); setWsDialog({ kind: "pair" }); }} />}
      {workspaceDialogs}
      {updatesApi.dialog && (
        <UpdateDialog dialog={updatesApi.dialog} version={version} onClose={updatesApi.close} onDownload={() => void updatesApi.download()} onCheck={() => void updatesApi.check(true)} />
      )}
      {hoverCard && (
        <PreviewCard html={hoverCard.html} fullPath={hoverCard.fullPath} x={hoverCard.x} y={hoverCard.y} />
      )}
      {dirtyPrompt && (
        <UnsavedDialog prompt={dirtyPrompt} onClose={() => setDirtyPrompt(null)}
          onDiscard={() => confirmDirtyDiscard()} onSave={() => void confirmDirtySave()} />
      )}
    </div>
  );
}
