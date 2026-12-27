import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DirectoryEntry, WorkspaceInfo } from "@takenotes/contracts/ipc";
import { classifyAttachment } from "@takenotes/core/attachments/import";
import { ancestorsOf, DEFAULT_EXPLORER_SORT, findByFirstLetters, nameProblem, parseExplorerSort, sortEntries, type ExplorerSort } from "@takenotes/core/explorer/sort";
import { isWslKind, moveToTrashLabel, trashName } from "@takenotes/platform/filesystem";
import { useAsk } from "@takenotes/ui/dom";
import { MAX_LISTED_FILES, workspaceIndex } from "../index/workspace-index";
import { fileName, joinRel, noteName, parentDir } from "../components/types";
import type { TreeState } from "../components/tree";
import { useIndexMeta } from "../stores/index-meta";
import { useSettingsStore } from "../stores/settings";
import { getBridge } from "../bridge";
import { askRename } from "../stores/rename-preview";
import { usePlatform } from "./use-platform";
import type { Notify } from "./use-notify";
import type { DocumentsApi } from "./use-documents";

/** Puts the keyboard back on a row once it is on screen, unless the person has gone somewhere else. */
function focusRow(rel: string): void {
  // The row may still be a moment away: a list that was just read again is drawn after this.
  const look = (frames: number): void => {
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (now && now !== document.body && !now.closest('[role="tree"]')) return;
      const row = document.querySelector<HTMLElement>(`[role="treeitem"][data-rel="${CSS.escape(rel)}"]`);
      if (!row) { if (frames > 0) look(frames - 1); return; }
      row.scrollIntoView({ block: "nearest" });
      row.focus({ preventScroll: true });
    });
  };
  look(10);
}

export type CreatingState = { dir: string; folder: boolean } | null;

export type FileTreeApi = {
  entries: DirectoryEntry[];
  allFiles: DirectoryEntry[];
  /** Every picture, for the notes that show them. Null until the folders were read. */
  allPictures: DirectoryEntry[] | null;
  /** Every folder in the workspace, empty ones too. */
  allFolders: string[];
  tree: TreeState;
  sidebarLoading: boolean;
  /** Why the folder could not be read. */
  loadError: string | null;
  creating: CreatingState;
  createName: string;
  setCreateName: (n: string) => void;
  /** What is wrong with the name being typed for a new folder or note. */
  createError: string | null;
  refresh: (ws: WorkspaceInfo) => Promise<void>;
  rebuild: (ws: WorkspaceInfo) => Promise<void>;
  toggleDir: (dir: string) => Promise<void>;
  beginCreate: (dir: string, folder: boolean) => void;
  createUntitledNote: (dir?: string) => Promise<void>;
  createUntitledCanvas: (dir?: string) => Promise<void>;
  cancelCreate: () => void;
  commitCreate: () => Promise<void>;
  commitRename: (entry: DirectoryEntry, newName: string) => Promise<void>;
  removeEntry: (entry: DirectoryEntry) => Promise<void>;
  /** Moves into a folder ("" = root). Offers Undo. Returns the new paths of what moved. */
  moveEntries: (rels: string[], destDir: string) => Promise<string[]>;
  /** The same from the "Move to folder" dialog: opens the folder and puts the keyboard on the row that moved. */
  moveAndShow: (rels: string[], destDir: string) => Promise<void>;
  /** Deterministic teardown of all workspace-scoped tree state (H5). */
  resetTree: () => void;
  select: (rel: string | null) => void;
  beginRename: (rel: string) => void;
  cancelRename: () => void;
  visibleRows: DirectoryEntry[];
  onTreeKeyDown: (e: React.KeyboardEvent) => void;
  /** Currently selected entry, if it still exists. */
  selectedEntry: DirectoryEntry | undefined;
  /** Directory a new note should land in (selected dir, else root). */
  preferredNewNoteDir: () => string;
  /** Explorer sort (persisted per-workspace, logical app-data/ui.json). */
  sort: ExplorerSort;
  setSort: (s: ExplorerSort) => void;
  /** Expand ancestors (loading as needed) + select. Used on Quick Open/palette/link open. */
  reveal: (rel: string) => Promise<void>;
  expandAll: () => Promise<void>;
  collapseAll: () => void;
};

/** File tree + entry mutations. Owns the root listing, lazy children,
 * creation/rename/delete flows, and keyboard navigation. Index and open-doc
 * side-effects go through the shared index store and the documents API. */
export function useFileTree(
  workspace: WorkspaceInfo | null,
  docs: DocumentsApi,
  notify: Notify,
  reportHealth: (message: string | null) => void,
): FileTreeApi {
  const { toast, errToast } = notify;
  const bumpIndex = useIndexMeta((s) => s.bump);
  const confirmTrash = useSettingsStore((s) => s.settings.confirmTrash);
  const autoUpdateLinks = useSettingsStore((s) => s.settings.autoUpdateLinks);
  const platform = usePlatform();
  const ask = useAsk();

  const [rootEntries, setEntries] = useState<DirectoryEntry[]>([]);
  // The app's own folder holds favourites and collections. It is not a place for notes.
  const entries = useMemo(() => rootEntries.filter((e) => e.relativePath !== ".takenotes"), [rootEntries]);
  const [tree, setTree] = useState<TreeState>({ expanded: new Set(), children: new Map(), loading: new Set(), renaming: null, selected: null });
  const [allFiles, setAllFiles] = useState<DirectoryEntry[]>([]);
  const [allPictures, setAllPictures] = useState<DirectoryEntry[] | null>(null);
  const [allFolders, setAllFolders] = useState<string[]>([]);
  const [creating, setCreating] = useState<CreatingState>(null);
  const [createName, setCreateNameState] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const setCreateName = useCallback((n: string) => { setCreateNameState(n); setCreateError(null); }, []);
  const [sidebarLoading, setSidebarLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Logical app-data/ui.json: sort persists per workspace, default name-asc.
  const [sort, setSortState] = useState<ExplorerSort>(DEFAULT_EXPLORER_SORT);
  /** Set by refresh(); the next rebuild() opens small top-level folders. */
  const autoExpandRef = useRef(false);
  /** Counts the runs of rebuild(), so a slow old one never replaces a newer one. */
  const rebuildRun = useRef(0);
  /** The workspace the list on screen belongs to. */
  const loadedFor = useRef<string | null>(null);
  const treeRef = useRef(tree);
  treeRef.current = tree;

  useEffect(() => {
    if (!workspace) return;
    try {
      const raw = localStorage.getItem(`takenotes.explorerSort.${workspace.workspaceId}`)
        ?? localStorage.getItem("takenotes.explorerSort");
      setSortState(raw ? parseExplorerSort(JSON.parse(raw)) : DEFAULT_EXPLORER_SORT);
    } catch {
      setSortState(DEFAULT_EXPLORER_SORT);
    }
  }, [workspace?.workspaceId]);

  const setSort = useCallback((s: ExplorerSort) => {
    setSortState(s);
    try {
      const ws = workspace?.workspaceId;
      localStorage.setItem(ws ? `takenotes.explorerSort.${ws}` : "takenotes.explorerSort", JSON.stringify(s));
    } catch { /* ignore */ }
  }, [workspace?.workspaceId]);

  // C1: loads take the workspace explicitly so open-time choreography never
  // depends on the hook's (possibly pre-open) captured workspace.
  const refresh = useCallback(async (ws: WorkspaceInfo) => {
    // Reading the same workspace again keeps the list on screen and the folders open.
    const again = loadedFor.current === ws.workspaceId;
    if (!again) setSidebarLoading(true);
    reportHealth(null);
    const bridge = getBridge();
    if (!bridge) { setSidebarLoading(false); errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }); return; }
    const res = await bridge.directory.list(ws.workspaceId, "");
    setSidebarLoading(false);
    if (!res.ok) {
      if (isWslKind(ws.type)) reportHealth(res.error.message);
      else if (again) errToast(res.error);
      else setLoadError(res.error.message);
      return;
    }
    setLoadError(null);
    if (!again) {
      loadedFor.current = ws.workspaceId;
      autoExpandRef.current = true;
      setEntries(res.result);
      setTree((p) => ({ ...p, children: new Map(), expanded: new Set(), renaming: null }));
      return;
    }
    const open = [...treeRef.current.expanded];
    const lists = await Promise.all(open.map((dir) => bridge.directory.list(ws.workspaceId, dir)));
    if (loadedFor.current !== ws.workspaceId) return;
    setEntries(res.result);
    setTree((p) => {
      const children = new Map(p.children);
      const expanded = new Set(p.expanded);
      // A closed folder is read again when it opens.
      for (const dir of children.keys()) if (!expanded.has(dir)) children.delete(dir);
      open.forEach((dir, i) => {
        const list = lists[i]!;
        if (list.ok) children.set(dir, list.result);
        else { children.delete(dir); expanded.delete(dir); }
      });
      return { ...p, children, expanded };
    });
  }, [errToast, reportHealth]);

  const rebuild = useCallback(async (ws: WorkspaceInfo) => {
    const run = ++rebuildRun.current;
    const bridge = getBridge();
    if (!bridge) return;
    // Quick-open index builds from directory.list, which is helper-backed
    // for WSL workspaces — no native-only gate here (§13, §18).
    const out: DirectoryEntry[] = [];
    const pictures: DirectoryEntry[] = [];
    const listings = new Map<string, DirectoryEntry[]>();
    const queue = [""];
    for (let i = 0; i < queue.length && out.length < MAX_LISTED_FILES; i++) {
      const dir = queue[i]!;
      const res = await bridge.directory.list(ws.workspaceId, dir);
      if (!res.ok) break;
      listings.set(dir, res.result);
      for (const e of res.result) {
        if (e.kind === "directory") queue.push(e.relativePath);
        else if (e.fileClass === "markdown" || e.fileClass === "text") out.push(e);
        else if (classifyAttachment(e.name) === "image") pictures.push(e);
      }
    }
    // A later run knows more than this one.
    if (run !== rebuildRun.current) return;
    setAllFiles(out);
    setAllPictures(pictures);
    setAllFolders(queue.filter((dir) => dir !== "" && dir !== ".takenotes" && !dir.startsWith(".takenotes/")));
    // Folders with more than 40 notes start collapsed; smaller ones start open.
    if (autoExpandRef.current) {
      autoExpandRef.current = false;
      const open = (listings.get("") ?? []).filter((e) => {
        if (e.kind !== "directory" || !listings.has(e.relativePath)) return false;
        const n = out.filter((f) => f.relativePath.startsWith(`${e.relativePath}/`)).length;
        return n > 0 && n <= 40;
      });
      if (open.length > 0) {
        setTree((p) => {
          const expanded = new Set(p.expanded);
          const children = new Map(p.children);
          for (const e of open) { expanded.add(e.relativePath); children.set(e.relativePath, listings.get(e.relativePath)!); }
          return { ...p, expanded, children };
        });
      }
    }
  }, []);

  /** Clear every workspace-scoped tree state (H5 teardown). The next open
   * repopulates via explicit loads; nothing from the old workspace lingers. */
  const resetTree = useCallback(() => {
    loadedFor.current = null;
    rebuildRun.current += 1;
    setLoadError(null);
    setEntries([]);
    setTree({ expanded: new Set(), children: new Map(), loading: new Set(), renaming: null, selected: null });
    setAllFiles([]);
    setAllPictures(null);
    setAllFolders([]);
    setCreating(null);
    setCreateName("");
    setSidebarLoading(false);
  }, [setCreateName]);

  const toggleDir = useCallback(async (dir: string) => {
    if (!workspace) return;
    const expanded = new Set(tree.expanded);
    if (expanded.has(dir)) {
      expanded.delete(dir);
      setTree((p) => ({ ...p, expanded }));
      return;
    }
    expanded.add(dir);
    if (!tree.children.has(dir)) {
      const loading = new Set(tree.loading).add(dir);
      setTree((p) => ({ ...p, expanded, loading }));
      const bridge = getBridge();
      if (!bridge) { setTree((p) => ({ ...p, expanded: new Set([...p.expanded].filter((d) => d !== dir)), loading: new Set() })); errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }); return; }
      const res = await bridge.directory.list(workspace.workspaceId, dir);
      const loading2 = new Set(tree.loading);
      loading2.delete(dir);
      if (res.ok) {
        setTree((p) => ({ ...p, loading: loading2, children: new Map(p.children).set(dir, res.result) }));
      } else {
        expanded.delete(dir);
        setTree((p) => ({ ...p, expanded, loading: loading2 }));
        errToast(res.error);
      }
      return;
    }
    setTree((p) => ({ ...p, expanded }));
  }, [workspace, tree, errToast]);

  const beginCreate = useCallback((dir: string, folder: boolean) => {
    setCreating({ dir, folder });
    setCreateName("");
    // The name is typed where the new entry will be, so its folder has to be open.
    if (dir && !treeRef.current.expanded.has(dir)) void toggleDir(dir);
  }, [setCreateName, toggleDir]);

  const cancelCreate = useCallback(() => {
    setCreating(null);
    setCreateName("");
    if (treeRef.current.selected) focusRow(treeRef.current.selected);
  }, [setCreateName]);

  const commitCreate = useCallback(async () => {
    if (!workspace || !creating || !createName.trim()) return;
    const ws = workspace;
    const creatingDir = creating.dir;
    const name = createName.trim();
    const problem = nameProblem(name);
    if (problem) { setCreateError(problem); return; }
    const siblings = creatingDir ? tree.children.get(creatingDir) ?? [] : entries;
    if (siblings.some((e) => e.name.toLowerCase() === name.toLowerCase())) { setCreateError(`“${name}” is already here.`); return; }
    // Folders go through directory.create; notes through file.create (parents
    // created implicitly). Both refresh the tree when complete.
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }); return; }
    if (creating.folder) {
      const rel = joinRel(creatingDir, name);
      const res = await bridge.directory.create(ws.workspaceId, rel);
      if (!res.ok) { errToast(res.error, `Couldn’t create the folder “${name}”`); return; }
      setCreating(null); setCreateName("");
      if (creatingDir) {
        const res2 = await bridge.directory.list(ws.workspaceId, creatingDir);
        if (res2.ok) setTree((p) => ({ ...p, children: new Map(p.children).set(creatingDir, res2.result) }));
      } else await refresh(ws);
      setTree((p) => ({ ...p, selected: rel }));
      focusRow(rel);
      await rebuild(ws);
      return;
    }
    const rel = joinRel(creatingDir, name);
    const target = (/\.md$/i.test(rel) ? rel : `${rel}.md`);
    const res = await bridge.file.create(ws.workspaceId, target);
    if (!res.ok) { errToast(res.error, `Couldn’t create “${noteName(target)}”`); return; }
    // Created files are empty: index the blank entry with its revision.
    workspaceIndex.upsert(ws.workspaceId, target, "", res.result);
    bumpIndex();
    setCreating(null); setCreateName("");
    if (creatingDir) {
      const res2 = await bridge.directory.list(ws.workspaceId, creatingDir);
      if (res2.ok) setTree((p) => ({ ...p, children: new Map(p.children).set(creatingDir, res2.result) }));
    } else await refresh(ws);
    await rebuild(ws);
    await docs.openFile(target);
  }, [workspace, creating, createName, setCreateName, entries, tree.children, errToast, refresh, rebuild, docs, bumpIndex]);

  /** The open folders at or under a path. Asked before a folder moves, because reading the list again forgets them. */
  const openUnder = (dir: string): string[] => [...treeRef.current.expanded].filter((d) => d === dir || d.startsWith(`${dir}/`));

  /** An open folder stays open under its new path, with the folders open in it. */
  const followFolder = useCallback(async (ws: WorkspaceInfo, wasOpen: string[], from: string, to: string) => {
    const bridge = getBridge();
    if (wasOpen.length === 0 || !bridge) return;
    const reopened = await Promise.all(wasOpen.map(async (old) => {
      const dir = to + old.slice(from.length);
      return { dir, list: await bridge.directory.list(ws.workspaceId, dir) };
    }));
    setTree((p) => {
      const expanded = new Set(p.expanded);
      const children = new Map(p.children);
      for (const d of wasOpen) { expanded.delete(d); children.delete(d); }
      for (const { dir, list } of reopened) if (list.ok) { expanded.add(dir); children.set(dir, list.result); }
      return { ...p, expanded, children };
    });
  }, []);

  const commitRename = useCallback(async (entry: DirectoryEntry, newName: string) => {
    if (!workspace) return;
    const ws = workspace;
    const dir = parentDir(entry.relativePath);
    const newRel = joinRel(dir, newName);
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }, "Couldn’t rename"); setTree((p) => ({ ...p, renaming: null })); return; }
    // Say what happens to links that point here before anything moves.
    if (!(await askRename(ws.workspaceId, entry.relativePath, newRel, entry.kind === "directory", autoUpdateLinks))) {
      setTree((p) => ({ ...p, renaming: null }));
      focusRow(entry.relativePath);
      return;
    }
    const wasOpen = openUnder(entry.relativePath);
    // Folders rename through directory.rename; files through file.rename.
    const res = entry.kind === "directory"
      ? await bridge.directory.rename(ws.workspaceId, entry.relativePath, newRel, { autoUpdateLinks })
      : await bridge.file.rename(ws.workspaceId, entry.relativePath, newRel, { autoUpdateLinks });
    setTree((p) => ({ ...p, renaming: null }));
    if (!res.ok) { errToast(res.error, "Couldn’t rename"); focusRow(entry.relativePath); return; }
    // Rename remaps open keys in place: baselines survive the rename.
    docs.renameEntryDocs(ws.workspaceId, entry.relativePath, newRel);
    // Rename moves the index entry without re-parsing (bytes unchanged).
    if (entry.kind === "directory") workspaceIndex.movePrefix(ws.workspaceId, entry.relativePath, newRel);
    else workspaceIndex.move(ws.workspaceId, entry.relativePath, newRel);
    bumpIndex();
    if (dir) {
      const res2 = await bridge.directory.list(ws.workspaceId, dir);
      if (res2.ok) setTree((p) => ({ ...p, children: new Map(p.children).set(dir, res2.result) }));
    } else await refresh(ws);
    await followFolder(ws, wasOpen, entry.relativePath, newRel);
    setTree((p) => ({ ...p, selected: newRel }));
    focusRow(newRel);
    await rebuild(ws);
  }, [workspace, errToast, refresh, rebuild, docs, bumpIndex, autoUpdateLinks, followFolder]);

  /** True once the folder is gone. */
  const deleteDirectory = useCallback(async (entry: DirectoryEntry): Promise<boolean> => {
    if (!workspace) return false;
    const ws = workspace;
    const bin = trashName(platform.platform);
    const failed = `Couldn’t delete the folder “${entry.name}”`;
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }, failed); return false; }
    const inside = allFiles.filter((f) => f.relativePath.startsWith(`${entry.relativePath}/`)).length;
    const what = `“${entry.name}”${inside === 0 ? "" : ` and everything in it (${inside.toLocaleString()} ${inside === 1 ? "note" : "notes"})`}`;
    const askForGood = (body: string): Promise<boolean> => ask({ title: "Delete this folder for good?", body, confirm: "Delete for good", destructive: true });
    // Linux folders have no bin, so there the folder is gone. Always say so first.
    let erased = isWslKind(ws.type);
    if (erased) {
      if (!await askForGood(`${what} will be deleted. A Linux folder has no ${bin}, so you can’t undo this.`)) return false;
      const res = await bridge.directory.delete(ws.workspaceId, entry.relativePath);
      if (!res.ok) {
        // Non-empty folders need an explicit recursive confirm (no silent wipe).
        if (res.error.code !== "DIRECTORY_NOT_EMPTY") { errToast(res.error, failed); return false; }
        // Said already, unless what is inside is something the file list doesn't show.
        if (inside === 0 && !await askForGood(`“${entry.name}” holds files that are not notes. They will be deleted too.`)) return false;
        const res2 = await bridge.directory.delete(ws.workspaceId, entry.relativePath, true);
        if (!res2.ok) { errToast(res2.error, failed); return false; }
      }
    } else {
      // A folder takes everything in it along, so it asks unless it is empty.
      const list = inside > 0 ? null : await bridge.directory.list(ws.workspaceId, entry.relativePath);
      const empty = list !== null && list.ok && list.result.length === 0;
      if ((!empty || confirmTrash) && !await ask({
        title: `Move to the ${bin}?`, confirm: moveToTrashLabel(platform.platform),
        body: `${what}${inside === 0 && !empty ? " and everything in it" : ""} will leave your workspace. You can put the folder back from the ${bin}.`,
      })) return false;
      const res = await bridge.file.trash(ws.workspaceId, entry.relativePath);
      if (!res.ok) {
        // Some drives have no bin. Nothing is erased without a second yes.
        if (!await askForGood(`“${entry.name}” could not be moved to the ${bin}. If you delete it for good, it is erased with everything in it, and you can’t undo this.`)) return false;
        const res2 = await bridge.directory.delete(ws.workspaceId, entry.relativePath, true);
        if (!res2.ok) { errToast(res2.error, failed); return false; }
        erased = true;
      }
    }
    docs.removeEntryDocs(ws.workspaceId, entry.relativePath);
    // Folder delete drops the whole index prefix (exact + everything under).
    workspaceIndex.removePrefix(ws.workspaceId, entry.relativePath);
    bumpIndex();
    const dir = parentDir(entry.relativePath);
    if (dir) {
      const res2 = await bridge.directory.list(ws.workspaceId, dir);
      if (res2.ok) setTree((p) => ({ ...p, children: new Map(p.children).set(dir, res2.result) }));
    } else await refresh(ws);
    await rebuild(ws);
    toast(erased ? `Folder “${entry.name}” deleted.` : `Folder “${entry.name}” moved to the ${bin}.`);
    return true;
  }, [workspace, confirmTrash, allFiles, ask, platform.platform, errToast, toast, refresh, rebuild, docs, bumpIndex]);

  /** True once the note is gone. */
  const trashEntry = useCallback(async (entry: DirectoryEntry): Promise<boolean> => {
    if (!workspace) return false;
    const ws = workspace;
    // WSL delete is permanent-delete in P1 (helper `file.delete`): label it
    // honestly — never "Move to trash" / Recycle Bin for WSL workspaces.
    const wsl = isWslKind(ws.type);
    const shown = noteName(entry.name);
    // WSL trash is permanent: always confirm. Native trash stays setting-gated.
    if (wsl) {
      if (!await ask({
        title: "Delete this note for good?", confirm: "Delete for good", destructive: true,
        body: `“${shown}” is in a Linux folder, which has no ${trashName(platform.platform)}. You can’t undo this.`,
      })) return false;
    } else if (confirmTrash && !await ask({
      title: `Move to the ${trashName(platform.platform)}?`, confirm: moveToTrashLabel(platform.platform),
      body: `“${shown}” leaves your workspace. You can put it back from the ${trashName(platform.platform)}.`,
    })) return false;
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }); return false; }
    // Keep the text so Undo can put the note back (the OS trash has no restore call).
    const before = wsl ? null : await bridge.file.read(ws.workspaceId, entry.relativePath);
    const res = await bridge.file.trash(ws.workspaceId, entry.relativePath);
    if (!res.ok) { errToast(res.error, `Couldn’t delete “${shown}”`); return false; }
    docs.removeEntryDocs(ws.workspaceId, entry.relativePath);
    workspaceIndex.removePrefix(ws.workspaceId, entry.relativePath);
    bumpIndex();
    const dir = parentDir(entry.relativePath);
    if (dir) {
      const res2 = await bridge.directory.list(ws.workspaceId, dir);
      if (res2.ok) setTree((p) => ({ ...p, children: new Map(p.children).set(dir, res2.result) }));
    } else await refresh(ws);
    // Reading every folder again takes seconds in a very large workspace. The
    // message with Undo does not wait for it.
    setAllFiles((files) => files.filter((f) => f.relativePath !== entry.relativePath));
    void rebuild(ws);
    if (isWslKind(ws.type)) toast(`“${shown}” deleted.`);
    else {
      const saved = before && before.ok ? before.result : null;
      toast(`“${shown}” moved to the ${trashName(platform.platform)}.`, "info", saved ? {
        label: "Undo",
        run: () => {
          void (async () => {
            const created = await bridge.file.create(ws.workspaceId, entry.relativePath);
            if (!created.ok) { errToast(created.error, "Couldn’t restore the note"); return; }
            const written = await bridge.file.write({
              workspaceId: ws.workspaceId, relativePath: entry.relativePath, content: saved.content,
              expectedHash: created.result.hash, newlineStyle: saved.newlineStyle, hadBom: saved.hadBom,
            });
            if (!written.ok) { errToast(written.error, "Couldn’t restore the note"); return; }
            workspaceIndex.upsert(ws.workspaceId, entry.relativePath, saved.content, written.result);
            bumpIndex();
            await reloadDir(ws, parentDir(entry.relativePath));
            setTree((p) => ({ ...p, selected: entry.relativePath }));
            focusRow(entry.relativePath);
            await rebuild(ws);
          })();
        },
      } : undefined);
    }
    return true;
  }, [workspace, confirmTrash, ask, errToast, toast, refresh, rebuild, docs, bumpIndex, platform.platform]);

  /** Re-list one directory without collapsing anything else. */
  const reloadDir = useCallback(async (ws: WorkspaceInfo, dir: string) => {
    const bridge = getBridge();
    if (!bridge) return;
    const res = await bridge.directory.list(ws.workspaceId, dir);
    if (!res.ok) return;
    if (dir === "") setEntries(res.result);
    else setTree((p) => ({ ...p, children: new Map(p.children).set(dir, res.result) }));
  }, []);

  /** Renames each [from, to] pair; returns the pairs that actually moved. */
  const applyMoves = useCallback(async (ws: WorkspaceInfo, pairs: Array<{ from: string; to: string; dir: boolean }>) => {
    const bridge = getBridge();
    const moved: typeof pairs = [];
    if (!bridge) return moved;
    for (const m of pairs) {
      const res = m.dir
        ? await bridge.directory.rename(ws.workspaceId, m.from, m.to, { autoUpdateLinks })
        : await bridge.file.rename(ws.workspaceId, m.from, m.to, { autoUpdateLinks });
      if (!res.ok) {
        if (res.error.code === "ALREADY_EXISTS") toast(`Couldn’t move “${noteName(m.from)}”. ${parentDir(m.to) ? `“${fileName(parentDir(m.to))}”` : "The top folder"} already has something with that name.`, "error");
        else errToast(res.error, `Couldn’t move “${noteName(m.from)}”`);
        continue;
      }
      docs.renameEntryDocs(ws.workspaceId, m.from, m.to);
      if (m.dir) workspaceIndex.movePrefix(ws.workspaceId, m.from, m.to);
      else workspaceIndex.move(ws.workspaceId, m.from, m.to);
      moved.push(m);
    }
    if (moved.length > 0) {
      bumpIndex();
      for (const d of new Set(moved.flatMap((m) => [parentDir(m.from), parentDir(m.to)]))) await reloadDir(ws, d);
      for (const m of moved) if (m.dir) await followFolder(ws, openUnder(m.from), m.from, m.to);
      await rebuild(ws);
    }
    return moved;
  }, [autoUpdateLinks, errToast, toast, docs, bumpIndex, reloadDir, rebuild, followFolder]);

  const moveEntries = useCallback(async (rels: string[], destDir: string) => {
    if (!workspace) return [];
    const ws = workspace;
    const kindOf = (rel: string): boolean => {
      for (const list of [entries, ...tree.children.values()]) {
        const e = list.find((x) => x.relativePath === rel);
        if (e) return e.kind === "directory";
      }
      return false;
    };
    const pairs = rels
      .filter((r) => parentDir(r) !== destDir && destDir !== r && !destDir.startsWith(`${r}/`))
      .map((from) => ({ from, to: joinRel(destDir, fileName(from)), dir: kindOf(from) }));
    if (pairs.length === 0) return [];
    const moved = await applyMoves(ws, pairs);
    if (moved.length === 0) return [];
    const label = moved.length === 1 ? `“${noteName(moved[0]!.to)}”` : `${moved.length} items`;
    toast(`Moved ${label} to ${destDir ? `“${fileName(destDir)}”` : "the top folder"}.`, "info", {
      label: "Undo",
      run: () => {
        void (async () => {
          const [back] = await applyMoves(ws, moved.map((m) => ({ from: m.to, to: m.from, dir: m.dir })));
          if (!back) return;
          setTree((p) => ({ ...p, selected: back.to }));
          focusRow(back.to);
        })();
      },
    });
    return moved.map((m) => m.to);
  }, [workspace, entries, tree.children, applyMoves, toast]);

  const visibleRows = useMemo(() => {
    const rows: DirectoryEntry[] = [];
    const walk = (list: DirectoryEntry[]): void => {
      for (const e of sortEntries(list, sort)) {
        rows.push(e);
        if (e.kind === "directory" && tree.expanded.has(e.relativePath)) {
          walk(tree.children.get(e.relativePath) ?? []);
        }
      }
    };
    walk(entries);
    return rows;
  }, [entries, tree.expanded, tree.children, sort]);

  const removeEntry = useCallback(async (entry: DirectoryEntry) => {
    // The keyboard goes to the row that takes this one's place.
    const inTree = document.activeElement?.closest('[role="tree"]') != null;
    const under = `${entry.relativePath}/`;
    const at = visibleRows.findIndex((r) => r.relativePath === entry.relativePath);
    const next = visibleRows.slice(at + 1).find((r) => !r.relativePath.startsWith(under)) ?? visibleRows[at - 1];
    const gone = await (entry.kind === "directory" ? deleteDirectory(entry) : trashEntry(entry));
    const target = gone ? next : entry;
    if (!inTree || !target) {
      // What had the focus went with the note.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) document.getElementById("main-content")?.focus();
      });
      return;
    }
    setTree((p) => ({ ...p, selected: target.relativePath }));
    focusRow(target.relativePath);
  }, [deleteDirectory, trashEntry, visibleRows]);

  const select = useCallback((rel: string | null) => {
    setTree((p) => ({ ...p, selected: rel }));
  }, []);

  const beginRename = useCallback((rel: string) => {
    setTree((p) => ({ ...p, renaming: rel }));
  }, []);

  const cancelRename = useCallback(() => {
    const rel = treeRef.current.renaming;
    setTree((p) => ({ ...p, renaming: null }));
    if (rel) focusRow(rel);
  }, []);

  const selectedEntry = useMemo(() => {
    if (!tree.selected) return undefined;
    return entries.concat(...tree.children.values()).find((x) => x.relativePath === tree.selected);
  }, [entries, tree.children, tree.selected]);

  const preferredNewNoteDir = useCallback(() => {
    const sel = tree.selected;
    const isDir = sel && entries.concat(...tree.children.values()).some((e) => e.relativePath === sel && e.kind === "directory");
    return isDir ? sel : "";
  }, [tree.selected, tree.children, entries]);

  const createUntitledNote = useCallback(async (dir = preferredNewNoteDir()) => {
    if (!workspace) return;
    const ws = workspace;
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }); return; }
    const existing = new Set(allFiles.map((f) => f.relativePath.toLowerCase()));
    let target = joinRel(dir, "Untitled.md");
    for (let i = 1; existing.has(target.toLowerCase()); i += 1) target = joinRel(dir, `Untitled ${i}.md`);
    let res = await bridge.file.create(ws.workspaceId, target);
    for (let i = 1; !res.ok && res.error.code === "ALREADY_EXISTS" && i < 100; i += 1) {
      target = joinRel(dir, `Untitled ${i}.md`);
      res = await bridge.file.create(ws.workspaceId, target);
    }
    if (!res.ok) { errToast(res.error, `Couldn’t create “${noteName(target)}”`); return; }
    workspaceIndex.upsert(ws.workspaceId, target, "", res.result);
    bumpIndex();
    if (dir) {
      const res2 = await bridge.directory.list(ws.workspaceId, dir);
      if (res2.ok) setTree((p) => ({ ...p, expanded: new Set(p.expanded).add(dir), children: new Map(p.children).set(dir, res2.result) }));
    } else await refresh(ws);
    await rebuild(ws);
    await docs.openFile(target);
  }, [workspace, allFiles, errToast, refresh, rebuild, docs, bumpIndex, preferredNewNoteDir]);

  // Step 7 Canvas: `Untitled.canvas` siblings next to notes. The file is
  // created empty, opened as a doc tab, then seeded with `{nodes:[],
  // edges:[]}` through the normal edit path — so dirty/autosave/CONFLICT
  // all apply and the index stays canvas-free via `syncFileIndex`.
  const createUntitledCanvas = useCallback(async (dir = preferredNewNoteDir()) => {
    if (!workspace) return;
    const ws = workspace;
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }); return; }
    const known = new Set<string>();
    for (const e of entries) known.add(e.relativePath.toLowerCase());
    for (const kids of tree.children.values()) for (const e of kids) known.add(e.relativePath.toLowerCase());
    for (const f of allFiles) known.add(f.relativePath.toLowerCase());
    let target = joinRel(dir, "Untitled.canvas");
    for (let i = 1; known.has(target.toLowerCase()); i += 1) target = joinRel(dir, `Untitled ${i}.canvas`);
    let res = await bridge.file.create(ws.workspaceId, target);
    for (let i = 1; !res.ok && res.error.code === "ALREADY_EXISTS" && i < 100; i += 1) {
      target = joinRel(dir, `Untitled ${i}.canvas`);
      res = await bridge.file.create(ws.workspaceId, target);
    }
    if (!res.ok) { errToast(res.error, `Couldn’t create “${noteName(target)}”`); return; }
    if (dir) {
      const res2 = await bridge.directory.list(ws.workspaceId, dir);
      if (res2.ok) setTree((p) => ({ ...p, expanded: new Set(p.expanded).add(dir), children: new Map(p.children).set(dir, res2.result) }));
    } else await refresh(ws);
    await docs.openFile(target);
    const { serializeCanvasDoc, emptyCanvas } = await import("@takenotes/core/canvas/model");
    docs.onEdit(`${ws.workspaceId}:${target}`, serializeCanvasDoc(emptyCanvas()));
  }, [workspace, entries, tree.children, allFiles, errToast, refresh, docs, preferredNewNoteDir]);

  const typedLetters = useRef({ text: "", at: 0 });
  const onTreeKeyDown = useCallback((e: React.KeyboardEvent) => {
    // Step 9: arrows belong to the tree rows only — sort selects, search
    // fields, and rename inputs keep their native keys.
    const el = (e.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]');
    if (tree.renaming || !el || e.ctrlKey || e.metaKey || e.altKey) return;
    const i = visibleRows.findIndex((r) => r.relativePath === el.dataset["rel"]);
    const row = visibleRows[i];
    if (!row) return;
    // Selection and DOM focus travel together (roving tabindex): the
    // row is focusable via tabIndex -1 even before it becomes the
    // Tab stop, so arrows never leave focus stranded behind.
    const go = (to: DirectoryEntry | undefined): void => {
      e.preventDefault();
      if (!to) return;
      setTree((p) => ({ ...p, selected: to.relativePath }));
      const target = document.querySelector<HTMLElement>(`[role="treeitem"][data-rel="${CSS.escape(to.relativePath)}"]`);
      target?.scrollIntoView({ block: "nearest" });
      target?.focus({ preventScroll: true });
    };
    const isDir = row.kind === "directory";
    const isOpen = isDir && tree.expanded.has(row.relativePath);
    const typed = typedLetters.current;
    const typing = typed.text !== "" && e.timeStamp - typed.at < 600;
    if (e.key === "ArrowDown") go(visibleRows[i + 1]);
    else if (e.key === "ArrowUp") go(visibleRows[i - 1]);
    else if (e.key === "Home") go(visibleRows[0]);
    else if (e.key === "End") go(visibleRows.at(-1));
    else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (isDir && !isOpen) void toggleDir(row.relativePath);
      else if (isOpen && visibleRows[i + 1]?.relativePath.startsWith(`${row.relativePath}/`)) go(visibleRows[i + 1]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (isOpen) void toggleDir(row.relativePath);
      else go(visibleRows.find((r) => r.relativePath === parentDir(row.relativePath)));
    } else if (e.key === "Enter" || (e.key === " " && !typing)) {
      // The same as a click, so a row opens the same way from both.
      e.preventDefault();
      el.click();
    } else if (e.key.length === 1) {
      typedLetters.current = { text: typing ? typed.text + e.key : e.key, at: e.timeStamp };
      const to = findByFirstLetters(visibleRows.map((r) => r.name), i, typedLetters.current.text);
      if (to >= 0) go(visibleRows[to]);
    }
  }, [tree.renaming, tree.expanded, visibleRows, toggleDir]);

  /** Expand every ancestor (loading missing levels), then select. No scroll-steal. */
  const reveal = useCallback(async (rel: string) => {
    if (!workspace) { select(rel); return; }
    const bridge = getBridge();
    const ancestors = ancestorsOf(rel);
    if (bridge) {
      for (const dir of ancestors) {
        let has = false;
        setTree((p) => { has = p.expanded.has(dir) && p.children.has(dir); return p; });
        if (!has) {
          const res = await bridge.directory.list(workspace.workspaceId, dir);
          if (res.ok) {
            const kids = res.result;
            setTree((p) => ({ ...p, expanded: new Set(p.expanded).add(dir), children: new Map(p.children).set(dir, kids) }));
          } else {
            setTree((p) => ({ ...p, expanded: new Set(p.expanded).add(dir) }));
          }
        } else {
          setTree((p) => ({ ...p, expanded: new Set(p.expanded).add(dir) }));
        }
      }
    }
    setTree((p) => ({ ...p, selected: rel }));
  }, [workspace, select]);

  const moveAndShow = useCallback(async (rels: string[], destDir: string) => {
    const [first] = await moveEntries(rels, destDir);
    if (first === undefined) return;
    await reveal(first);
    focusRow(first);
  }, [moveEntries, reveal]);

  const expandAll = useCallback(async () => {
    if (!workspace) return;
    const bridge = getBridge();
    if (!bridge) return;
    const expanded = new Set<string>();
    const children = new Map<string, DirectoryEntry[]>();
    const queue = [""];
    const rootRes = await bridge.directory.list(workspace.workspaceId, "");
    if (rootRes.ok) {
      setEntries(rootRes.result);
      children.set("", rootRes.result);
    }
    // Seed queue from current root state (bounded like rebuild).
    const seed: DirectoryEntry[] = rootRes.ok ? rootRes.result : entries;
    for (const e of seed) if (e.kind === "directory") { queue.push(e.relativePath); expanded.add(e.relativePath); }
    for (let i = 0; i < queue.length && children.size < 2000; i++) {
      const dir = queue[i]!;
      if (dir === "") continue;
      if (children.has(dir)) {
        for (const e of children.get(dir) ?? []) {
          if (e.kind === "directory" && !expanded.has(e.relativePath)) { expanded.add(e.relativePath); queue.push(e.relativePath); }
        }
        continue;
      }
      const res = await bridge.directory.list(workspace.workspaceId, dir);
      if (!res.ok) continue;
      children.set(dir, res.result);
      for (const e of res.result) {
        if (e.kind === "directory" && !expanded.has(e.relativePath)) { expanded.add(e.relativePath); queue.push(e.relativePath); }
      }
    }
    setTree((p) => {
      const merged = new Map(p.children);
      for (const [k, v] of children) merged.set(k, v);
      return { ...p, expanded: new Set([...p.expanded, ...expanded]), children: merged };
    });
  }, [workspace, entries]);

  const collapseAll = useCallback(() => {
    setTree((p) => ({ ...p, expanded: new Set() }));
  }, []);

  // Sorted views: folders-first always; sort applies within kind.
  const sortedEntries = useMemo(() => sortEntries(entries, sort), [entries, sort]);
  const sortedTree = useMemo(() => {
    const children = new Map<string, DirectoryEntry[]>();
    for (const [k, v] of tree.children) children.set(k, sortEntries(v, sort));
    return { ...tree, children };
  }, [tree, sort]);

  return {
    entries: sortedEntries, allFiles, allPictures, allFolders, tree: sortedTree, sidebarLoading, loadError, creating, createName, setCreateName, createError,
    refresh, rebuild, toggleDir, beginCreate, createUntitledNote, createUntitledCanvas, cancelCreate, commitCreate, commitRename,
    removeEntry, moveEntries, moveAndShow, resetTree, select, beginRename, cancelRename, visibleRows, onTreeKeyDown,
    preferredNewNoteDir, selectedEntry, sort, setSort, reveal, expandAll, collapseAll,
  };
}
