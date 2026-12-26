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
import { PAGE_VIEWS, type PageView } from "./components/pages";
import { TitleBar, ActivityRail, StatusBar, type SidebarView } from "./components/chrome";
import { buildWorkspaceIndex, syncFileIndex, workspaceIndex } from "./index/workspace-index";
import { resolveCreateTarget } from "@takenotes/core/explorer/sort";
import { closeWorkspaceFlow, followUnresolvedLinkFlow, linkMentionFlow, openWorkspaceFlow, refreshWorkspaceFlow, resolveWikilinkTarget } from "./workspace-flows";
import { sessionOf } from "./panes";
import { indexedEntryToQuickOpenItem } from "@takenotes/core/commands/palette";
import { PreviewCard } from "./components/outline";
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
import { TemplatePicker } from "./components/template-picker";
import { ImportDialog } from "./components/import-dialog";
import { TaskDialog } from "./components/task-dialog";
import { isCanvasPath } from "./components/canvas";
import { loadPropertyRegistry } from "./index/property-registry";
import { renamePropertyKey } from "@takenotes/core/properties/summary";
import { collectTodayTasks } from "@takenotes/core/productivity/today";
import { dailyNotePath } from "@takenotes/core/productivity/daily";
import { templateDate } from "@takenotes/core/productivity/templates";
import { SettingsDialog } from "./components/settings";
import { WslDialog } from "./components/wsl-dialog";
import { UpdateDialog } from "./components/update-dialog";
import { HistoryDialog } from "./components/history-dialog";
import { useRenamePreview } from "./stores/rename-preview";
import { CompareDialog, RenamePreviewDialog } from "./components/trust-ui";
import { buildFileMenu, buildTabMenu, type MenuOps } from "./components/menus";
import { getBridge } from "./bridge";
import { createNoteWith } from "./note-copy";
import { isWslKind } from "@takenotes/platform/filesystem";
import { fileName, joinRel, parentDir, type CtxMenu } from "./components/types";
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

/** Remembered panel visibility; anything unreadable falls back to the default. */
function readFlag(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "true";
  } catch { return fallback; }
}

/** Composition root. Owns shell-level UI state (view, sidebar, palette,
 * menus, which dialog is open, version) and the flows between domains
 * (opening and closing a workspace). Every feature domain (documents, tree,
 * search, recovery, WSL, updates, commands) owns its state in its hook, and
 * every column of the window is its own component; App wires them together. */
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

  // Shell UI state: local, single-component, never leaves App.
  const [view, setViewRaw] = useState<SidebarView>("files");
  const [page, setPage] = useState<PageView | null>(null);
  // Today/Calendar/Tags/Properties/Collections/Graph open as pages in the
  // main column (prototype); files/search/outline/favorites stay sidebar views.
  const setView = useCallback((v: SidebarView): void => {
    if ((PAGE_VIEWS as readonly string[]).includes(v)) { setPage(v as PageView); return; }
    setPage(null);
    setViewRaw(v);
  }, []);
  const [sidebarOpen, setSidebarOpen] = useState(() => readFlag("takenotes.sidebarOpen", true));
  const [sidebarWidth, setSidebarWidth] = useState(() => Number(localStorage.getItem("takenotes.sidebarWidth") ?? 256) || 256);
  // Per-pane collapse (Step 2 shell seam): one flag per left pane, persisted.
  const [paneCollapsed, setPaneCollapsed] = useState<Record<SidebarView, boolean>>(() => {
    try {
      return { files: false, search: false, outline: false, recent: false, favorites: false, today: false, calendar: false, ...JSON.parse(localStorage.getItem("takenotes.paneCollapsed") ?? "{}") };
    } catch {
      return { files: false, search: false, outline: false, recent: false, favorites: false, today: false, calendar: false };
    }
  });
  const togglePaneCollapse = useCallback((v: SidebarView) => {
    setPaneCollapsed((p) => {
      const next = { ...p, [v]: !p[v] };
      try { localStorage.setItem("takenotes.paneCollapsed", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const [palette, setPalette] = useState<{ initialQuery: string } | null>(null);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menu, setMenu] = useState<CtxMenu>(null);
  const [dirtyPrompt, setDirtyPrompt] = useState<UnsavedPrompt | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [rightOpen, setRightOpen] = useState(() => readFlag("takenotes.rightOpen", true));
  // Opening Search always puts the caret in its field, so the words that
  // follow are never typed into the note. The panel clears the request.
  const [searchFocus, setSearchFocus] = useState(false);
  const openSearch = useCallback(() => {
    setSettingsOpen(false);
    setFocusMode(false);
    setView("search");
    setSidebarOpen(true);
    setSearchFocus(true);
  }, [setView]);
  useEffect(() => {
    try { localStorage.setItem("takenotes.sidebarOpen", String(sidebarOpen)); localStorage.setItem("takenotes.rightOpen", String(rightOpen)); } catch { /* layout memory is a convenience */ }
  }, [sidebarOpen, rightOpen]);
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
  const [wsDialog, setWsDialog] = useState<null | { kind: "create" } | { kind: "server"; address: string } | { kind: "pair" }>(null);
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
          onCreate={async (name) => { const err = await workspaceApi.createWorkspace(name); if (!err) setWsDialog(null); return err; }} />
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
  // Stable identity: an inline closure here would recreate updatesApi.check
  // on every render and re-run the startup effect (IPC storm + dialog reset).
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const updatesApi = useUpdates(notify, platform.capabilities.updates, closeSettings);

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
    setView,
    openSearch,
    setSidebarOpen,
    setRightOpen,
    toggleFocusMode: () => setFocusMode((v) => !v),
    openSettings: () => setSettingsOpen(true),
    openPalette: (q) => setPalette({ initialQuery: q }),
    openPage: (p) => { setSettingsOpen(false); setPage(p); },
    openShortcuts: () => setShortcutsOpen(true),
    requestCloseTab,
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
    if (!read.ok) { toast(`Couldn't read template "${templateRel}".`); return; }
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

  const { captureTask, rescheduleTask, scheduleTaskAt, toggleTask } = useTaskWrites({
    workspace, docsApi, treeApi, searchApi, settings, todayKey, toast, bumpIndex,
    remember: commandsApi.remember, closeTaskDialog: () => setTaskDialogOpen(false),
  });

  useGlobalKeyboard({
    paletteOpen: palette !== null || templatePickerOpen || taskDialogOpen,
    platform,
    tree: treeApi,
    docs: docsApi,
    executeCommand: commandsApi.executeCommand,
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
    addFavorite: (entry) => {
      const group = favoritesApi.doc.groups[0]?.name ?? "default";
      void favoritesApi.addEntry(group, entry.kind === "directory"
        ? { type: "folder", target: entry.relativePath }
        : { type: "file", target: entry.relativePath });
    },
  }), [requestCloseTab, requestRemoveEntry, treeApi, commandsApi.executeCommand, workspaceApi, refreshWorkspace, favoritesApi]);

  const showFileMenu = useCallback((e: React.MouseEvent, entry: DirectoryEntry) => {
    e.preventDefault();
    e.stopPropagation();
    const ws = workspaceApi.workspace;
    if (!ws) return;
    setMenu(buildFileMenu(e, entry, {
      workspaceId: ws.workspaceId, workspaceType: ws.type, platform, shortcut: sc, ops: menuOps,
    }));
  }, [workspaceApi.workspace, platform, menuOps]);

  const showTabMenu = useCallback((key: string, e: React.MouseEvent) => {
    e.preventDefault();
    setMenu(buildTabMenu(e, key, docsApi.layout, { shortcut: sc, ops: menuOps }));
  }, [docsApi.layout, menuOps]);

  const quickOpenFiles = useMemo(
    () => (workspace ? workspaceIndex.list(workspace.workspaceId).map(indexedEntryToQuickOpenItem) : []),
    [workspace?.workspaceId, indexVersion],
  );

  // Today pane (productivity step 3): overdue + due-today + scheduled-today
  // derived from the document index, memoised on the index version so every
  // mutation (typing, capture, drag) refreshes it. No database anywhere.
  // Daily-note existence + recent files ride the same memo (ADR-0011
  // aggregate: tasks, Daily state, recents — recents refresh as files open).
  // todayKey ticks at local midnight so the pane rolls over without reload.
  const todayGroups = useMemo(() => {
    if (!workspace) return null;
    try {
      const today = todayKey;
      const entries = workspaceIndex.list(workspace.workspaceId);
      const known = new Set(entries.map((e) => e.relativePath));
      const dailyPath = dailyNotePath(today);
      return {
        today,
        groups: collectTodayTasks(entries, today),
        daily: { relativePath: dailyPath, exists: known.has(dailyPath) },
        recents: recents.recents.filter((r) => known.has(r)).slice(0, 5),
      };
    } catch {
      return null;
    }
  }, [workspace?.workspaceId, indexVersion, recents.recents, todayKey]);

  // Right-sidebar link panes (Step 4): derived from the typed edge table +
  // entries, memoised on the index version so every mutation refreshes them.
  const linkGraph = useMemo(() => {
    if (!workspace) return null;
    return { edges: workspaceIndex.edges(workspace.workspaceId), entries: workspaceIndex.list(workspace.workspaceId) };
  }, [workspace?.workspaceId, indexVersion]);

  // Phase 3 panes (Step 6): tags / properties / collections read the same
  // parse-once index, memoised on the index version like every other pane.
  const phase3Entries = useMemo(
    () => (workspace ? workspaceIndex.list(workspace.workspaceId) : null),
    [workspace?.workspaceId, indexVersion],
  );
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
  const [pendingUpdate, setPendingUpdate] = useState<string | null>(null);
  useEffect(() => {
    const d = updatesApi.dialog;
    if (d?.phase === "available" && d.latest) setPendingUpdate(d.latest);
  }, [updatesApi.dialog]);
  const activeDocKey = docsApi.layout.activeKey;
  useEffect(() => { setPage(null); setSettingsOpen(false); }, [activeDocKey]);
  const activeIndexEntry = useMemo(() => {
    const rel = docsApi.activeTab?.relativePath;
    if (!workspace || !rel) return null;
    return workspaceIndex.get(workspace.workspaceId, rel) ?? null;
  }, [workspace?.workspaceId, docsApi.activeTab?.relativePath, indexVersion]);
  const propertyRegistry = useMemo(
    () => (workspace ? loadPropertyRegistry(undefined, workspace.workspaceId) : {}),
    [workspace?.workspaceId],
  );
  const runSearchQuery = useCallback((query: string) => {
    setView("search");
    setSidebarOpen(true);
    searchApi.setQuery(query);
  }, [searchApi]);

  // Phase 3 global property rename: every note carrying `oldName` gets a
  // YAML-preserving key move (refuse-to-clobber per file), written against
  // its read revision so CONFLICT — never silent overwrite — on races.
  // Open tabs converge via the Step 0 reconcile contract.
  const [renamingProp, setRenamingProp] = useState(false);
  const renamePropertyEverywhere = useCallback(async (oldName: string, newName: string) => {
    const ws = workspaceApi.workspace;
    const bridge = getBridge();
    if (!ws || !bridge) { toast("Desktop bridge unavailable — open via the Electron app.", "error"); return; }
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
        ? `Renamed ${oldName} → ${newName} in ${renamed} note${renamed === 1 ? "" : "s"} (${skipped} skipped).`
        : `Renamed ${oldName} → ${newName} in ${renamed} note${renamed === 1 ? "" : "s"}.`);
    } finally {
      setRenamingProp(false);
    }
  }, [workspaceApi.workspace, docsApi, toast, bumpIndex]);
  const openLinkTarget = useCallback((rel: string) => {
    void docsApi.openFile(rel).then(() => void treeApi.reveal(rel));
  }, [docsApi, treeApi]);

  // Step 4 follow-to-create: a link to a nonexistent note resolves its
  // creation path from the link text → creates → opens → reveals, with
  // tree/index converging after. Failures toast honestly; success is silent.
  const followLink = useCallback(async (rawTarget: string, fromPath: string) => {
    const ws = workspaceApi.workspace;
    const bridge = getBridge();
    if (!ws || !bridge) { toast("Desktop bridge unavailable — open via the Electron app.", "error"); return; }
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
    if (result.status === "invalid") toast(`Can't create a note from "${rawTarget}".`, "error");
    else if (result.status === "failed") toast(`Couldn't create ${result.rel}.`, "error");
  }, [workspaceApi.workspace, treeApi, docsApi, searchApi, toast, bumpIndex]);

  useUriActions({ workspace, docsApi, docsRef, treeApi, searchApi, toast, bumpIndex, runSearchQuery, followLink, gotoLine });

  // Step 4 alias action: convert an unlinked mention into `[[Canon|Alias]]
  // (Markdown form when wikilinks are off). One occurrence per tap; open
  // tabs converge via the Step 0 reload-or-CONFLICT contract. Success is
  // silent — the panes rebuild from the refreshed index.
  const linkMention = useCallback(async (from: string, matchedText: string, target: string) => {
    const ws = workspaceApi.workspace;
    const bridge = getBridge();
    if (!ws || !bridge) { toast("Desktop bridge unavailable — open via the Electron app.", "error"); return; }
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
    if (result.status === "conflict") toast(`${result.rel} changed on disk — mention NOT linked. Try again.`, "error");
    else if (result.status === "not-found") toast(`Mention no longer found in ${result.rel}.`, "error");
    else if (result.status === "failed") toast(`Couldn't link the mention in ${result.rel}.`, "error");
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
    if (!created.ok) { notify.errToast(created.error, "Couldn't make a copy"); return; }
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
        { label: "Rename", shortcut: "F2", run: () => { const i = document.querySelector<HTMLInputElement>(".note-title-input"); i?.focus(); i?.select(); } },
        { label: "Make a copy", run: () => void makeCopy(key) },
        { label: "Insert from a template…", run: () => window.dispatchEvent(new Event("takenotes:open-template-picker")) },
        { label: "Version history…", run: () => void docsApi.openHistory(key) },
        { label: plain ? "Back to the page view" : "Edit as plain text…", run: () => setPlainDocs((cur) => { const n = new Set(cur); if (n.has(session)) n.delete(session); else n.add(session); return n; }) },
        { label: "---", run: () => undefined },
        { label: ws && isWslKind(ws.type) ? "Delete permanently…" : "Move to trash", danger: true, disabled: !entry, run: () => entry && void treeApi.removeEntry(entry) },
      ],
    });
  }, [docsApi, plainDocs, treeApi, workspaceApi.workspace, makeCopy]);


  // Esc toggles focus mode (only the page stays). It never competes with an
  // open menu, dialog, find bar or completion list: those take Esc first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented || !workspaceApi.workspace) return;
      if (document.querySelector("dialog[open], .ui-menu, .ui-palette, .ui-popover, .cm-tooltip, .cm-panel, .fmt-bubble")) return;
      const inPage = !!(e.target as HTMLElement | null)?.closest?.(".cm-editor, .note-title-input");
      if (focusMode || (inPage && docsApi.activeTab)) { e.preventDefault(); setFocusMode((v) => !v); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusMode, docsApi.activeTab, workspaceApi.workspace]);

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
        <TitleBar workspace={null} platform={platform} onQuickOpen={() => {}} />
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
          {updatesApi.dialog?.phase === "available" && updatesApi.dialog.latest && (
            <div className="update-banner" role="status">
              <span>Version {updatesApi.dialog.latest} is available.</span>
              <Button variant="primary" onClick={() => void updatesApi.download()}>Download &amp; install</Button>
            </div>
          )}
        </WelcomeScreen>
        {wslApi.dialog && <WslDialog dialog={wslApi.dialog} onDistro={(d) => void wslApi.fetchUsers(d)} onConnect={(data) => void wslApi.connect(data)} onClose={wslApi.close} onPairLink={() => { wslApi.close(); setWsDialog({ kind: "pair" }); }} />}
        {workspaceDialogs}
        {updatesApi.dialog && (
          <UpdateDialog dialog={updatesApi.dialog} version={version} onClose={updatesApi.close} onDownload={() => void updatesApi.download()} />
        )}
      </div>
    );
  }

  const openFromPage = (rel: string, line?: number): void => {
    setPage(null);
    void docsApi.openFile(rel).then(() => { void treeApi.reveal(rel); if (line) gotoLine(line); });
  };
  const pageBody = (v: PageView): JSX.Element => (
    <PageBody
      page={v}
      entries={phase3Entries}
      linkGraph={linkGraph}
      todayGroups={todayGroups}
      todayKey={todayKey}
      activePath={docsApi.activeTab?.relativePath ?? null}
      activeEntry={activeIndexEntry}
      propertyRegistry={propertyRegistry}
      renamingProp={renamingProp}
      collections={collectionsApi}
      executeCommand={commandsApi.executeCommand}
      onLeavePage={() => setPage(null)}
      onOpen={openFromPage}
      onTickTask={toggleTask}
      onScheduleTask={scheduleTaskAt}
      onRescheduleTask={rescheduleTask}
      onRenameProperty={renamePropertyEverywhere}
      runSearch={runSearchQuery}
    />
  );

  const healthError = workspaceApi.healthError;
  return (
    <div className="app">
      {/* Step 9 keyboard entry: hidden until focused, jumps past the rail
        and sidebar straight to the note surface. */}
      <a
        href="#main-content"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >Skip to editor</a>
      {bridgeBanner}
      {!focusMode && (
        <TitleBar
          workspace={workspace}
          platform={platform}
          onQuickOpen={() => commandsApi.executeCommand("quickOpen.open")}
          onNewNote={() => commandsApi.executeCommand("note.new")}
          rightOpen={rightOpen}
          onToggleRight={() => setRightOpen((v) => !v)}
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
                for (const k of keys) await docsApi.save(k);
                return true;
              }}
              onDiscardAll={() => { for (const d of Object.values(docsApi.layout.docs)) if (d.dirty) docsApi.discardDraft(d.key); }}
            />
          }
        />
      )}
      <div className="body">
        {!focusMode && settings.ribbonVisible && (
          <ActivityRail view={view} page={page} platform={platform} onView={(v) => { if (v === "search") openSearch(); else { setView(v); setSidebarOpen(true); } }} onPage={(v) => { setSettingsOpen(false); setPage((cur) => (cur === v ? null : v)); }} onSettings={() => setSettingsOpen(true)} onShortcuts={() => setShortcutsOpen(true)} />
        )}
        {!focusMode && sidebarOpen && (
          <Sidebar
            view={view}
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
            collapsed={paneCollapsed}
            onToggleCollapse={togglePaneCollapse}
            shortcut={sc}
            executeCommand={commandsApi.executeCommand}
            toast={toast}
            setMenu={setMenu}
            setView={setView}
            setSidebarOpen={setSidebarOpen}
            showFileMenu={showFileMenu}
            hoverFilePreview={hoverFilePreview}
            clearHover={clearHover}
            gotoLine={gotoLine}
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
            ? <SettingsDialog asPage settings={settings} onChange={setSettings} version={version} platform={platform} hotkeys={hotkeys} updatesEnabled={platform.capabilities.updates} onCheckUpdates={() => void updatesApi.check(true)} mcp={getBridge()?.mcp} onClose={() => setSettingsOpen(false)} />
            : page ? pageBody(page) : null}
          shortcut={sc}
          onActivateTab={(k) => { setPage(null); setSettingsOpen(false); docsApi.activateDocKey(k); }}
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
          toast={toast}
        />
        {!focusMode && workspace && linkGraph && rightOpen && !page && !settingsOpen && (
          <SidePanel
            doc={docsApi.activeTab && !isCanvasPath(docsApi.activeTab.relativePath)
              ? { key: docsApi.activeTab.key, relativePath: docsApi.activeTab.relativePath, content: docsApi.activeTab.content } : null}
            entries={linkGraph.entries}
            edges={linkGraph.edges}
            registry={propertyRegistry}
            onClose={() => setRightOpen(false)}
            onGotoLine={gotoLine}
            onOpen={openLinkTarget}
            onCreate={(target) => docsApi.activeTab && void followLink(target, docsApi.activeTab.relativePath)}
            onLinkIt={(from, matched, target) => void linkMention(from, matched, target)}
            onEditContent={(key, content) => docsApi.onEdit(key, content)}
            onFixAsText={(key) => { const d = docsApi.layout.docs[key]; if (d) setPlainDocs((cur) => new Set(cur).add(sessionOf(d))); }}
            onPinHeading={(rel, heading) => { void favoritesApi.addEntry(favoritesApi.doc.groups[0]?.name ?? "default", { type: "heading", target: `${rel}#${heading}` }); toast("Heading added to Favourites."); }}
          />
        )}
      </div>
      {!focusMode && (
        <StatusBar
          workspace={workspace}
          words={docsApi.words}
          line={docsApi.cursor.line}
          col={docsApi.cursor.col}
          doc={docsApi.saveState}
          savedAt={docsApi.activeTab?.savedAt ?? ""}
          connection={healthError ? "disconnected" : workspace.connection}
          fileCount={treeApi.allFiles.length}
          indexWarning={indexNotice}
          updateVersion={pendingUpdate}
          onReviewUpdate={() => void updatesApi.check(true)}
          onOpenHistory={docsApi.activeTab ? () => void docsApi.openHistory(docsApi.activeTab!.key) : undefined}
        />
      )}
      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
      {palette && (
        <CommandMenu
          initialQuery={palette.initialQuery}
          files={quickOpenFiles}
          recents={recents.recents}
          commands={commandsApi.commands}
          recentCommands={commandsApi.recentCommands}
          tags={aggregateTags(phase3Entries ?? []).map((t) => ({ tag: t.tag, count: t.files }))}
          onSearch={(q) => { setPage(null); setSettingsOpen(false); setView("search"); setSidebarOpen(true); searchApi.setQuery(q); }}
          onOpenTag={(tag) => runSearchQuery(`tag:${tag}`)}
          onAddTask={async (text, scheduled) => { await captureTask({ text, ...(scheduled ? { scheduled } : {}), target: "inbox" }); return true; }}
          onOpenFile={(rel) => { commandsApi.remember("quickOpen.open"); void docsApi.openFile(rel).then(() => void treeApi.reveal(rel)); }}
          onCreateFile={(name) => {
            commandsApi.remember("quickOpen.open");
            void (async () => {
              const ws = workspaceApi.workspace;
              const bridge = getBridge();
              if (!ws || !bridge) return;
              const target = resolveCreateTarget(name, treeApi.preferredNewNoteDir());
              if (!target.ok) { toast(target.error); return; }
              const created = await bridge.file.create(ws.workspaceId, target.rel);
              if (!created.ok) { toast(`Couldn't create "${target.rel}".`); return; }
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
      {shortcutsOpen && <ShortcutsDialog commands={commandsApi.commands} onClose={() => setShortcutsOpen(false)} />}
      {taskDialogOpen && workspaceApi.workspace && (
        <TaskDialog
          target={settings.taskCaptureTarget}
          onSubmit={(input) => void captureTask(input)}
          onClose={() => setTaskDialogOpen(false)}
        />
      )}
      {fileDetails && docsApi.layout.docs[fileDetails] && (
        <FileDetailsDialog doc={docsApi.layout.docs[fileDetails]!} words={docsApi.words}
          mtimeMs={treeApi.allFiles.find((x) => x.relativePath === docsApi.layout.docs[fileDetails]!.relativePath)?.mtimeMs}
          onClose={() => setFileDetails(null)} />
      )}
      {templatePickerOpen && workspaceApi.workspace && docsApi.activeTab && (
        <TemplatePicker
          allPaths={treeApi.entries.filter((e) => e.kind === "file").map((e) => e.relativePath)}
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
        <CompareDialog compare={docsApi.compare} name={fileName(docsApi.layout.docs[docsApi.compare.docKey]!.relativePath)}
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
      {wslApi.dialog && <WslDialog dialog={wslApi.dialog} onDistro={(d) => void wslApi.fetchUsers(d)} onConnect={(data) => void wslApi.connect(data)} onClose={wslApi.close} />}
      {updatesApi.dialog && (
        <UpdateDialog dialog={updatesApi.dialog} version={version} onClose={updatesApi.close} onDownload={() => void updatesApi.download()} />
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
