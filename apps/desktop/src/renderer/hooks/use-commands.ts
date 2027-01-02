import { useCallback, useEffect, useMemo, useState } from "react";
import type { WorkspaceInfo } from "@takenotes/contracts/ipc";
import { COMMAND_DEFINITIONS, CommandRegistry, type CommandId } from "@takenotes/core/commands/registry";
import { workspaceIndex } from "../index/workspace-index";
import { useIndexMeta } from "../stores/index-meta";
import { activeDoc } from "../panes";
import type { CommandItem } from "../components/palette";
import { useAsk } from "@takenotes/ui/dom";
import { getBridge } from "../bridge";
import { CREATE_TODAY } from "../questions";
import type { PlatformState } from "./use-platform";
import type { SidebarView } from "../components/chrome";
import type { PageView } from "../components/pages";
import type { DocumentsApi } from "./use-documents";
import type { FileTreeApi } from "./use-file-tree";

export type CommandsDeps = {
  workspace: WorkspaceInfo | null;
  docs: DocumentsApi;
  tree: FileTreeApi;
  platform: PlatformState;
  /** Settings opt-in: `workspace.openWsl` enables only when true (and supported). */
  wslEnabled: boolean;
  openLocal: () => void;
  openWslDialog: () => void;
  closeWorkspace: () => void;
  refreshAll: () => void;
  checkUpdates: () => void;
  setView: (v: SidebarView) => void;
  /** Shows Search with the caret in its field. */
  openSearch: () => void;
  setSidebarOpen: (v: boolean | ((p: boolean) => boolean)) => void;
  toggleSidePanel: () => void;
  /** Opens a main-column page (same as the rail buttons). */
  openPage: (p: PageView) => void;
  openShortcuts: () => void;
  toggleFocusMode: () => void;
  openSettings: () => void;
  openPalette: (initialQuery: string) => void;
  /** Single-tab close prompts on dirty; bulk paths use silent closeTab. */
  requestCloseTab?: (key: string) => void;
  renameNote: () => void;
  deleteNote: () => void;
  /** Step 2 override-aware label (defaults to platform.shortcutLabel). */
  shortcutLabel?: (id: CommandId) => string;
  /** Step 2 Favorites: palette-accessible add of the active note. */
  addActiveToFavorites?: () => void;
};

export type CommandsApi = {
  commands: CommandItem[];
  executeCommand: (id: CommandId) => void;
  newNote: () => void;
  recentCommands: string[];
  remember: (id: CommandId) => void;
};

/** Command dispatch: palette/menu/keyboard share one path. Owns recent
 * commands and the definitions fetch; handlers delegate to the domain
 * hooks, so this layer coordinates but holds no domain state itself. */
export function useCommands(deps: CommandsDeps): CommandsApi {
  const { workspace, docs, tree, platform } = deps;
  const ask = useAsk();
  const bumpIndex = useIndexMeta((s) => s.bump);
  const [recentCommands, setRecentCommands] = useState<string[]>([]);
  const [commandDefinitions, setCommandDefinitions] = useState([...COMMAND_DEFINITIONS]);

  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    void bridge.commands.list().then((res) => {
      if (res.ok) setCommandDefinitions(res.result);
    }).catch(() => undefined);
  }, []);

  const rememberCommand = useCallback((id: CommandId) => {
    setRecentCommands((p) => [id, ...p.filter((c) => c !== id)].slice(0, 10));
  }, []);

  const newNote = useCallback(() => {
    if (!workspace) { deps.openLocal(); return; }
    // A closed sidebar stays closed: the new note opens in the note column.
    deps.setView("files");
    void tree.createUntitledNote(tree.preferredNewNoteDir());
  }, [workspace, deps, tree]);

  const openToday = useCallback(async () => {
    if (!workspace) { deps.openLocal(); return; }
    const ws = workspace;
    const bridge = getBridge();
    if (!bridge) { deps.openLocal(); return; }
    const info = await bridge.daily.getToday(workspace.workspaceId);
    if (!info.ok) return;
    if (info.result.exists) {
      await docs.openFile(info.result.relativePath);
      return;
    }
    if (!await ask(CREATE_TODAY)) return;
    const created = await getBridge()?.daily.createToday(workspace.workspaceId);
    if (!created) return;
    if (!created.ok) return;
    workspaceIndex.upsert(workspace.workspaceId, created.result.relativePath, created.result.content, created.result.revision);
    bumpIndex();
    void tree.refresh(ws);
    void tree.rebuild(ws);
    await docs.openFile(created.result.relativePath);
  }, [workspace, deps, docs, tree, bumpIndex, ask]);

  /* Single registry table (Step 2): one entry per command holds its
   * runner + enablement predicate. Nothing dispatches outside this
   * registry — palette, menus, and keyboard all go through
   * executeCommand below. */
  const registry = useMemo(() => {
    const runners: Partial<Record<CommandId, () => void>> = {
      "note.new": () => newNote(),
      "note.open": () => deps.openPalette(""),
      "note.openToday": () => { void openToday(); },
      "note.close": () => { const a = activeDoc(docs.layout); if (a) (deps.requestCloseTab ?? docs.closeTab)(a.key); },
      "note.reopenClosed": () => { void docs.reopenClosedTab(); },
      "workspace.open": () => { deps.openLocal(); },
      "workspace.openWsl": () => { deps.openWslDialog(); },
      "workspace.close": () => { if (workspace) void deps.closeWorkspace(); },
      "workspace.refresh": () => { if (workspace) { deps.refreshAll(); } },
      "editor.save": () => { void docs.save(); },
      "search.open": () => deps.openSearch(),
      "quickOpen.open": () => deps.openPalette(""),
      "palette.open": () => deps.openPalette(">"),
      "view.toggleSidebar": () => deps.setSidebarOpen((v) => !v),
      "view.toggleRightPanel": () => deps.toggleSidePanel(),
      "view.toggleFocus": () => deps.toggleFocusMode(),
      // Step 9 zoom quick-adjust: events keep settings (the persisted
      // factor) as the single source — App applies them without
      // remounting editors. Main-menu native roles still compound on top
      // until slice 6c unifies the zoom path.
      "app.zoomIn": () => window.dispatchEvent(new CustomEvent("takenotes:zoom-in")),
      "app.zoomOut": () => window.dispatchEvent(new CustomEvent("takenotes:zoom-out")),
      "app.zoomReset": () => window.dispatchEvent(new CustomEvent("takenotes:zoom-reset")),
      "view.nextTab": () => docs.cycleTab(true),
      "view.prevTab": () => docs.cycleTab(false),
      "view.tab1": () => docs.activateTabByIndex(0),
      "view.tab2": () => docs.activateTabByIndex(1),
      "view.tab3": () => docs.activateTabByIndex(2),
      "view.tab4": () => docs.activateTabByIndex(3),
      "view.tab5": () => docs.activateTabByIndex(4),
      "view.tab6": () => docs.activateTabByIndex(5),
      "view.tab7": () => docs.activateTabByIndex(6),
      "view.tab8": () => docs.activateTabByIndex(7),
      "view.tab9": () => docs.activateTabByIndex(8),
      "settings.open": () => deps.openSettings(),
      "app.checkForUpdates": () => { deps.checkUpdates(); },
      "app.closeWindow": () => window.close(),
      "editor.find": () => window.dispatchEvent(new CustomEvent("takenotes:editor-find")),
      "tree.rename": () => deps.renameNote(),
      "tree.trash": () => deps.deleteNote(),
      "tree.expandAll": () => { void tree.expandAll(); },
      "tree.collapseAll": () => tree.collapseAll(),
      "favorites.addActive": () => deps.addActiveToFavorites?.(),
      "template.insert": () => window.dispatchEvent(new CustomEvent("takenotes:open-template-picker")),
      "task.new": () => window.dispatchEvent(new CustomEvent("takenotes:open-task-dialog")),
      "today.open": () => deps.openPage("today"),
      "calendar.open": () => deps.openPage("calendar"),
      "tags.open": () => deps.openPage("tags"),
      "tasks.open": () => deps.openPage("tasks"),
      "folder.new": () => { deps.setView("files"); deps.setSidebarOpen(true); tree.beginCreate(tree.preferredNewNoteDir(), true); },
      "shortcuts.show": () => deps.openShortcuts(),
      "properties.open": () => deps.openPage("properties"),
      "collections.open": () => deps.openPage("collections"),
      "graph.open": () => deps.openPage("graph"),
      "canvas.new": () => { void tree.createUntitledCanvas(tree.preferredNewNoteDir()); },
      "file.import": () => window.dispatchEvent(new CustomEvent("takenotes:open-import-dialog")),
    };
    const whenFor = (id: CommandId): boolean => {
      if (id === "editor.save" || id === "editor.find" || id === "note.close" || id === "tree.rename" || id === "tree.trash") return activeDoc(docs.layout) !== null;
      if (id === "note.reopenClosed") return docs.layout.closedTabs.length > 0;
      if (id === "view.nextTab" || id === "view.prevTab") return docs.layout.openKeys.length > 1;
      if (id.startsWith("view.tab")) {
        const index = Number(id.replace("view.tab", "")) - 1;
        return docs.layout.openKeys[index] !== undefined;
      }
      if (id === "workspace.refresh" || id === "workspace.close" || id === "search.open" || id === "note.openToday") return workspace !== null;
      if (id === "workspace.openWsl") return platform.capabilities.wsl && deps.wslEnabled;
      if (id === "app.checkForUpdates") return platform.capabilities.updates;
      // workspace.switch stays registered-but-disabled: P1 requires the ID
      // (see P1_REQUIRED_COMMAND_IDS), but no switcher UI exists yet — the
      // palette has no workspace mode and recents live only on the welcome
      // screen. Do NOT retarget this to openLocal: that would mislabel the
      // folder picker as a switcher. Enable for real once a recent-workspace
      // picker lands.
      if (id === "tree.expandAll" || id === "tree.collapseAll") return workspace !== null;
      if (id === "favorites.addActive") return activeDoc(docs.layout) !== null;
      if (id === "template.insert") return workspace !== null && activeDoc(docs.layout) !== null;
      if (id === "task.new" || id === "canvas.new" || id === "file.import") return workspace !== null;
      if (id === "today.open" || id === "tasks.open" || id === "folder.new") return workspace !== null;
      if (id === "shortcuts.show") return true;
      if (id === "calendar.open") return workspace !== null;
      if (id === "tags.open" || id === "properties.open" || id === "collections.open" || id === "graph.open") return workspace !== null;
      return runners[id] !== undefined;
    };
    return new CommandRegistry(
      COMMAND_DEFINITIONS.map((definition) => ({
        ...definition,
        run: runners[definition.id],
        when: () => whenFor(definition.id),
      })),
    );
  }, [newNote, openToday, docs, workspace, deps, platform.capabilities.wsl, platform.capabilities.updates]);

  const commandEnabled = useCallback((id: CommandId): boolean => registry.isEnabled(id, undefined), [registry]);

  const executeCommand = useCallback((id: CommandId) => {
    if (!registry.isEnabled(id, undefined)) return;
    rememberCommand(id);
    void registry.execute(id, undefined).catch(() => undefined);
  }, [registry, rememberCommand]);

  const labelFor = deps.shortcutLabel ?? platform.shortcutLabel;
  const commands: CommandItem[] = useMemo(() => commandDefinitions.map((definition) => ({
    ...definition,
    shortcut: labelFor(definition.id),
    enabled: commandEnabled(definition.id),
    run: () => executeCommand(definition.id),
  })), [commandDefinitions, labelFor, commandEnabled, executeCommand]);

  /* Native menu → same command dispatch (§59). Menu accelerators and the
   * palette forward CommandIds here; mouse and keyboard share one path. */
  useEffect(() => {
    const off = getBridge()?.events.onCommand((id: CommandId) => executeCommand(id));
    return () => { off?.(); };
  }, [executeCommand]);

  return { commands, executeCommand, newNote, recentCommands, remember: rememberCommand };
}

export type { CommandId };
