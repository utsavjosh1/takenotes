import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RecoverySnapshotMeta, WorkspaceInfo } from "@takenotes/contracts/ipc";
import { syncFileIndex, workspaceIndex } from "../index/workspace-index";
import { useAsk } from "@takenotes/ui/dom";
import { fileName, joinRel, noteName, parentDir } from "../components/types";
import {
  activateDoc,
  activateTabByIndex as activateTabByIndexInLayout,
  activeDoc,
  applyRename,
  closeDocInPane,
  createLayout,
  docBySession,
  markConflict,
  markDeleted,
  markOffline,
  markReadOnly,
  markSaved,
  markSaveFailed,
  markSaving,
  openDocInPane,
  paneDocs,
  popClosedTab,
  removeDocsForEntry,
  reorderTabs as reorderTabsInLayout,
  replaceDocContent,
  resolveDoc,
  sessionOf,
  togglePinned,
  updateDocContent,
  type PaneLayout,
} from "../panes";
import { useIndexMeta } from "../stores/index-meta";
import { useSettingsStore } from "../stores/settings";
import { askRename } from "../stores/rename-preview";
import { getBridge } from "../bridge";
import { createKeyedQueue } from "../keyed-queue";
import { createNoteWith } from "../note-copy";
import { countWords } from "@takenotes/core/markdown/words";
import { classifySaveFailure, decideExternalChange, saveFailureWords, saveStateOf, type SaveState } from "@takenotes/core/save/decisions";
import type { Notify } from "./use-notify";
import type { RecentsApi } from "./use-recents";

/** How long a note whose save failed waits before it is tried again without being asked. */
const SAVE_RETRY_MS = 5000;

export type RecoveryEntry = { content: string; updatedAt: number; stale: boolean; diskChanged: boolean };
export type HistoryDialogState = { docKey: string; loading: boolean; error: string | null; snapshots: RecoverySnapshotMeta[] };
export type Cursor = { line: number; col: number };
export type SaveView = "clean" | "conflict" | "saving" | "dirty" | "saved";
export type CompareState = { docKey: string; mine: string; theirs: string };

/** Draft IPC guards: the dev loop rebuilds main/preload only on restart,
 *  so a hot-reloaded renderer can run against a stale main without draft
 *  handlers (or a stale preload without the `draft` bridge). Drafts are
 *  best-effort recovery data — their absence must never break file open,
 *  save, or spam unhandled rejections. All three helpers degrade to no-op. */
async function safeDraftGet(
  workspaceId: string,
  relativePath: string,
): Promise<{ content: string; baseRevisionHash: string; updatedAt: number; stale: boolean } | null> {
  try {
    const bridge = getBridge()?.draft;
    if (!bridge || typeof bridge.get !== "function") return null;
    const res = await bridge.get(workspaceId, relativePath);
    return res.ok ? res.result : null;
  } catch {
    return null;
  }
}

function safeDraftPut(args: { workspaceId: string; relativePath: string; baseRevisionHash: string; content: string }): void {
  try {
    const bridge = getBridge()?.draft;
    if (!bridge || typeof bridge.put !== "function") return;
    void bridge.put(args).catch(() => undefined);
  } catch {
    /* recovery-data only: never break editing */
  }
}

function safeDraftClear(workspaceId: string, relativePath: string): void {
  try {
    const bridge = getBridge()?.draft;
    if (!bridge || typeof bridge.clear !== "function") return;
    void bridge.clear(workspaceId, relativePath).catch(() => undefined);
  } catch {
    /* recovery-data only: never break saving */
  }
}

async function safeRecoveryCapture(args: {
  workspaceId: string;
  relativePath: string;
  content: string;
  reason: "edit" | "save" | "close" | "shutdown" | "restore-before" | "before-overwrite" | "before-reload" | "before-agent-undo";
}): Promise<void> {
  try {
    const bridge = getBridge()?.recovery;
    if (!bridge || typeof bridge.captureChanged !== "function") return;
    const res = await bridge.captureChanged(args);
    if (!res.ok) console.error("[recovery] snapshot failed", { code: res.error.code, message: res.error.message });
  } catch (err) {
    console.error("[recovery] snapshot failed", err);
  }
}

export type DocumentsApi = {
  layout: PaneLayout;
  activeTab: ReturnType<typeof activeDoc>;
  cursor: Cursor;
  words: number;
  saveView: SaveView;
  /** One of the seven trust-layer states for the active note. */
  saveState: SaveState | "clean";
  compare: CompareState | null;
  openCompare: (docKey: string) => Promise<void>;
  closeCompare: () => void;
  /** Deleted outside the app: write the open text back to its original path. */
  restoreDeleted: (docKey: string) => Promise<void>;
  copyToNewNote: (docKey: string, content?: string) => Promise<void>;
  readSnapshot: (snapshotId: string) => Promise<string | null>;
  copySnapshotToNewNote: (snapshotId: string) => Promise<void>;
  /** Tell open notes the connection went down or came back. */
  setConnected: (connected: boolean) => void;
  recovery: Record<string, RecoveryEntry>;
  historyDialog: HistoryDialogState | null;
  closeHistory: () => void;
  openFile: (relativePath: string) => Promise<void>;
  onEdit: (docKey: string, content: string) => void;
  /** Same, from an open editor: named by `sessionOf`, so no keystroke is lost while a rename lands. */
  onEditorEdit: (session: string, content: string) => void;
  save: (docKey?: string) => Promise<boolean>;
  reloadFromDisk: (docKey?: string) => Promise<void>;
  reconcileExternalChange: (relativePath: string) => Promise<void>;
  keepMyVersion: (docKey?: string) => Promise<void>;
  renameNoteTitle: (docKey: string, title: string) => Promise<boolean>;
  closeTab: (key: string) => void;
  closeTabWithoutPreserve: (key: string) => void;
  togglePinnedTab: (key: string) => void;
  reopenClosedTab: () => Promise<void>;
  renameEntryDocs: (workspaceId: string, oldRel: string, newRel: string) => void;
  removeEntryDocs: (workspaceId: string, entryRel: string) => void;
  restoreDraft: (key: string) => void;
  discardDraft: (key: string) => void;
  openHistory: (docKey?: string) => Promise<void>;
  copyRecoverySnapshot: (snapshotId: string) => Promise<void>;
  restoreRecoverySnapshot: (snapshotId: string) => Promise<void>;
  activateDocKey: (key: string) => void;
  cycleTab: (forward: boolean) => void;
  activateTabByIndex: (index: number) => void;
  reorderTabs: (from: string, to: string) => void;
  handleCursor: (line: number, col: number) => void;
  reset: () => void;
};

/** Open documents + crash-recovery drafts + history. One lifecycle: dirty
 * buffers feed drafts, saves obsolete them, restores resolve them — so
 * layout and recovery live in one domain hook, not two. */
export function useDocuments(
  workspace: WorkspaceInfo | null,
  notify: Notify,
  recents: RecentsApi,
): DocumentsApi {
  const ask = useAsk();
  const { toast, errToast, copyText } = notify;
  const bumpIndex = useIndexMeta((s) => s.bump);
  // Single tab layout. Dirty, revision baselines, conflict, and save
  // progress live per DOCUMENT — saving one tab never alters another's
  // state. Layout is window-local, never persisted.
  // `layoutRef` always holds the newest layout, so work that waits for the
  // disk never acts on the one it started from.
  const [layout, setLayoutState] = useState(() => createLayout());
  const layoutRef = useRef(layout);
  const setLayout = useCallback((change: (l: PaneLayout) => PaneLayout) => {
    layoutRef.current = change(layoutRef.current);
    setLayoutState(layoutRef.current);
  }, []);
  const [queue] = useState(createKeyedQueue);
  const [cursor, setCursor] = useState<Cursor>({ line: 1, col: 1 });
  // Crash-recovery drafts (userData store, main process). Keyed by tab key.
  // This is RECOVERY data only: `Saved` is shown exclusively for bytes that
  // reached the note file. A persisted draft never flips the save indicator.
  const [recovery, setRecovery] = useState<Record<string, RecoveryEntry>>({});
  const [historyDialog, setHistoryDialog] = useState<HistoryDialogState | null>(null);
  const [compare, setCompare] = useState<CompareState | null>(null);
  const recoveryLastEditCapture = useRef<Record<string, number>>({});

  const activeTab = activeDoc(layout);

  const openFile = useCallback(async (relativePath: string) => {
    if (!workspace) return;
    const key = `${workspace.workspaceId}:${relativePath}`;
    if (layout.docs[key]) {
      // Already open: reveal it. State (dirty/conflict/baseline) is kept —
      // reopening never resets revision baselines.
      setLayout((l) => activateDoc(l, key));
      setCursor({ line: 1, col: 1 });
      return;
    }
    // Recovery draft check runs alongside the read (paths only, never contents, in logs).
    // safeDraftGet degrades to null against a stale main/preload without draft support.
    const bridge = getBridge();
    if (!bridge) { toast("Files can only be opened in the takenotes app.", "error"); return; }
    const [res, draft] = await Promise.all([
      bridge.file.read(workspace.workspaceId, relativePath),
      safeDraftGet(workspace.workspaceId, relativePath),
    ]);
    if (!res.ok) {
      // Trace the full read chain (renderer → IPC → supervisor → helper).
      // Paths only, never contents.
      console.error("[file-read] open failed", {
        workspaceId: workspace.workspaceId,
        workspaceType: workspace.type,
        relativePath,
        code: res.error.code,
        message: res.error.message,
      });
      if ((res.error.code === "NOT_FOUND" || res.error.code === "INVALID_PATH") && draft && draft.content) {
        // File deleted/moved externally: retain the draft as an unsaved tab.
        // The note file is untouched (it is already gone); nothing is written.
        setLayout((l) => openDocInPane(l, "main", { key, relativePath, content: draft.content, dirty: true, revisionHash: "", newlineStyle: "lf", hadBom: false, conflict: false, loadError: null, saving: false, savedAt: "" }));
        setCursor({ line: 1, col: 1 });
        setRecovery((p) => ({ ...p, [key]: { content: draft.content, updatedAt: draft.updatedAt, stale: draft.stale, diskChanged: true } }));
        toast("The file is gone, but your last text is still here. Save it to keep it.", "error");
        return;
      }
      if (res.error.code === "TOO_LARGE" || res.error.code === "UNSUPPORTED_ENCODING") {
        setLayout((l) => openDocInPane(l, "main", { key, relativePath, content: "", dirty: false, revisionHash: "", newlineStyle: "lf", hadBom: false, conflict: false, loadError: res.error.message, saving: false, savedAt: "" }));
      } else errToast(res.error, `Couldn’t open “${noteName(relativePath)}”`);
      return;
    }
    const file = res.result;
    setLayout((l) => openDocInPane(l, "main", { key, relativePath, content: file.content, dirty: false, revisionHash: file.revision.hash, newlineStyle: file.newlineStyle, hadBom: file.hadBom, conflict: false, loadError: null, saving: false, savedAt: "" }));
    setCursor({ line: 1, col: 1 });
    if (draft && draft.content !== file.content) {
      // A recovery draft exists and differs from disk: never auto-apply.
      // baseRevisionHash === current disk hash → disk unchanged since the
      // draft was taken → offer restore. Otherwise BOTH are kept and the
      // user chooses explicitly (reload-from-disk vs restore-draft).
      setRecovery((p) => ({
        ...p,
        [key]: { content: draft.content, updatedAt: draft.updatedAt, stale: draft.stale, diskChanged: draft.baseRevisionHash !== file.revision.hash },
      }));
    } else if (draft) {
      // Draft matches disk: nothing to recover; drop it silently.
      safeDraftClear(workspace.workspaceId, relativePath);
    }
    recents.recordFile(relativePath);
  }, [workspace, layout, toast, errToast, recents]);

  // Edits name their document so tab switching never changes which buffer
  // gets dirtied.
  const onEdit = useCallback((docKey: string, content: string) => {
    setLayout((l) => updateDocContent(l, docKey, content));
    const doc = layoutRef.current.docs[docKey];
    if (!workspace || !doc || doc.loadError) return;
    const now = Date.now();
    const last = recoveryLastEditCapture.current[docKey] ?? 0;
    if (last === 0 || now - last >= 60 * 1000) {
      recoveryLastEditCapture.current[docKey] = now;
      void safeRecoveryCapture({ workspaceId: workspace.workspaceId, relativePath: doc.relativePath, content, reason: "edit" });
    }
  }, [workspace, setLayout]);

  const onEditorEdit = useCallback((session: string, content: string) => {
    const doc = docBySession(layoutRef.current, session);
    if (doc) onEdit(doc.key, content);
  }, [onEdit]);

  // Save names its document explicitly (default: active tab). Only the
  // target doc's dirty/conflict/baseline change — neighbors are untouched.
  // Resolves true once the text is in the file.
  const save = useCallback(async (docKey?: string): Promise<boolean> => {
    if (!workspace) return false;
    const asked = docKey ? layoutRef.current.docs[docKey] : activeDoc(layoutRef.current);
    if (!asked || asked.loadError) return false;
    const session = sessionOf(asked);
    // One note's saves and renames take turns, and each turn reads the note
    // as it is now: a save never writes to a name that has just changed.
    return queue(session, async () => {
      const target = docBySession(layoutRef.current, session);
      if (!target) return false;
      const onDoc = (change: (l: PaneLayout, key: string) => PaneLayout): void => setLayout((l) => {
        const cur = docBySession(l, session);
        return cur ? change(l, cur.key) : l;
      });
      const rel = target.relativePath;
      await safeRecoveryCapture({ workspaceId: workspace.workspaceId, relativePath: rel, content: target.content, reason: "save" });
      recoveryLastEditCapture.current[target.key] = Date.now();
      onDoc((l, key) => markSaving(l, key, true));
      const bridge = getBridge();
      if (!bridge) { onDoc((l, key) => markSaving(l, key, false)); toast("Files can only be opened in the takenotes app.", "error"); return false; }
      const res = await bridge.file.write({
        workspaceId: workspace.workspaceId,
        relativePath: rel,
        content: target.content,
        expectedHash: target.revisionHash,
        newlineStyle: target.newlineStyle,
        hadBom: target.hadBom,
      });
      if (!res.ok) {
        const failure = classifySaveFailure(res.error.code);
        const moved = docBySession(layoutRef.current, session)?.relativePath !== rel;
        // Moved in the file list while this save ran: the edits are still
        // unsaved, and autosave writes them to the new place.
        if (moved) onDoc((l, key) => markSaving(l, key, false));
        else if (failure === "conflict") onDoc(markConflict);
        else if (failure === "readonly") onDoc(markReadOnly);
        else if (failure === "offline") onDoc((l, key) => markOffline(l, key, true));
        else if (failure === "deleted") onDoc(markDeleted);
        else {
          console.error("[file-write] save failed", { relativePath: rel, code: res.error.code, message: res.error.message });
          onDoc((l, key) => markSaveFailed(l, key, { ...saveFailureWords(res.error), message: res.error.message }));
        }
        return false;
      }
      onDoc((l, key) => {
        const cur = l.docs[key];
        const saved = markSaved(l, key, res.result.hash, new Date().toLocaleTimeString());
        // Keystrokes typed during the write must stay dirty against the new
        // baseline — otherwise autosave never refires and they die on close.
        return cur && cur.content !== target.content ? updateDocContent(saved, key, cur.content) : saved;
      });
      // File changed → replace exactly this index entry (content + the
      // authoritative post-write revision: zero extra reads).
      syncFileIndex(workspaceIndex, workspace.workspaceId, rel, target.content, res.result);
      bumpIndex();
      // The file now holds the truth: the recovery draft is obsolete.
      setRecovery((p) => {
        if (!(target.key in p)) return p;
        const next = { ...p };
        delete next[target.key];
        return next;
      });
      safeDraftClear(workspace.workspaceId, rel);
      return true;
    });
  }, [workspace, queue, setLayout, toast, bumpIndex]);

  const autosaveMs = useSettingsStore((s) => s.settings.autosaveMs);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (autosaveTimer.current) {
      clearTimeout(autosaveTimer.current);
      autosaveTimer.current = null;
    }
    if (!workspace) return;
    const dirtyDocs = Object.values(layout.docs).filter((d) => d.dirty && !d.saving && !d.conflict && !d.deleted && !d.readOnly && !d.offline && !d.loadError && d.revisionHash);
    if (dirtyDocs.length === 0) return;
    // After a failed save, wait longer before trying by itself again.
    const failing = dirtyDocs.every((d) => d.saveError);
    autosaveTimer.current = setTimeout(() => {
      autosaveTimer.current = null;
      for (const doc of dirtyDocs) void save(doc.key);
    }, failing ? Math.max(autosaveMs, SAVE_RETRY_MS) : autosaveMs);
    return () => {
      if (autosaveTimer.current) {
        clearTimeout(autosaveTimer.current);
        autosaveTimer.current = null;
      }
    };
  }, [workspace, layout.docs, save, autosaveMs]);

  const reloadFromDisk = useCallback(async (docKey?: string) => {
    if (!workspace) return;
    const target = docKey ? layout.docs[docKey] : activeDoc(layout);
    if (!target) return;
    console.error("[file-read] reload request", {
      workspaceId: workspace.workspaceId,
      workspaceType: workspace.type,
      relativePath: target.relativePath,
    });
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }, "Couldn’t read the file again"); return; }
    const res = await bridge.file.read(workspace.workspaceId, target.relativePath);
    if (!res.ok) {
      console.error("[file-read] reload failed", {
        workspaceId: workspace.workspaceId,
        workspaceType: workspace.type,
        relativePath: target.relativePath,
        code: res.error.code,
        message: res.error.message,
      });
      errToast(res.error, "Couldn’t read the file again"); return; }
    if (target.dirty) await safeRecoveryCapture({ workspaceId: workspace.workspaceId, relativePath: target.relativePath, content: target.content, reason: "before-reload" });
    setLayout((l) => resolveDoc(l, target.key, res.result.content, res.result.revision.hash));
    syncFileIndex(workspaceIndex, workspace.workspaceId, target.relativePath, res.result.content, res.result.revision);
    bumpIndex();
  }, [workspace, layout, errToast, bumpIndex]);

  const reconcileExternalChange = useCallback(async (relativePath: string) => {
    if (!workspace) return;
    const key = `${workspace.workspaceId}:${relativePath}`;
    const bridge = getBridge();
    if (!bridge) return;
    const reconcile = async (): Promise<void> => {
      const res = await bridge.file.read(workspace.workspaceId, relativePath);
      if (!res.ok && classifySaveFailure(res.error.code) !== "deleted") return;
      if (!res.ok) {
        workspaceIndex.remove(workspace.workspaceId, relativePath);
        bumpIndex();
        setLayout((l) => markDeleted(l, key));
        return;
      }
      syncFileIndex(workspaceIndex, workspace.workspaceId, relativePath, res.result.content, res.result.revision);
      bumpIndex();
      const disk = { exists: true, rev: res.result.revision.hash };
      // Decided on the note as it is now: words typed while the file was read
      // count as unsaved, and are never replaced.
      const decide = () => {
        const cur = layoutRef.current.docs[key];
        return cur ? decideExternalChange({ dirty: cur.dirty, baseRev: cur.revisionHash }, disk).kind : null;
      };
      if (decide() === "reload-quietly") {
        // The text on screen is replaced, so keep what was there first.
        await safeRecoveryCapture({ workspaceId: workspace.workspaceId, relativePath, content: layoutRef.current.docs[key]!.content, reason: "before-reload" });
      }
      const action = decide();
      if (action === "conflict") setLayout((l) => markConflict(l, key));
      else if (action === "reload-quietly") {
        setLayout((l) => resolveDoc(l, key, res.result.content, res.result.revision.hash));
        toast("This note was changed somewhere else and is up to date now.");
      }
    };
    const open = layoutRef.current.docs[key];
    // Waits for a save of this note, so our own write is not taken for someone else's.
    await (open ? queue(sessionOf(open), reconcile) : reconcile());
  }, [workspace, queue, setLayout, bumpIndex, toast]);

  const keepMyVersion = useCallback(async (docKey?: string) => {
    if (!workspace) return;
    const target = docKey ? layout.docs[docKey] : activeDoc(layout);
    if (!target) return;
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }); return; }
    const res = await bridge.file.read(workspace.workspaceId, target.relativePath);
    if (!res.ok) { errToast(res.error); return; }
    const diskHash = res.result.revision.hash;
    // About to overwrite the other version: keep it in history first.
    await safeRecoveryCapture({ workspaceId: workspace.workspaceId, relativePath: target.relativePath, content: res.result.content, reason: "before-overwrite" });
    const res2 = await bridge.file.write({
      workspaceId: workspace.workspaceId, relativePath: target.relativePath, content: target.content,
      expectedHash: diskHash, newlineStyle: target.newlineStyle, hadBom: target.hadBom,
    });
    if (!res2.ok) { errToast(res2.error); return; }
    setLayout((l) => {
      const cur = l.docs[target.key];
      const saved = markSaved(l, target.key, res2.result.hash, new Date().toLocaleTimeString());
      return cur && cur.content !== target.content ? updateDocContent(saved, target.key, cur.content) : saved;
    });
    // Conflict resolved by overwrite: the file changed → re-parse it.
    syncFileIndex(workspaceIndex, workspace.workspaceId, target.relativePath, target.content, res2.result);
    bumpIndex();
  }, [workspace, layout, errToast, bumpIndex]);

  const copyToNewNote = useCallback(async (docKey: string, content?: string) => {
    if (!workspace) return;
    const doc = layout.docs[docKey];
    const bridge = getBridge();
    if (!doc || !bridge) return;
    const stem = fileName(doc.relativePath).replace(/\.md$/i, "");
    const dir = parentDir(doc.relativePath);
    let rel = joinRel(dir, `${stem} (copy).md`);
    const copy = { content: content ?? doc.content, newlineStyle: doc.newlineStyle, hadBom: doc.hadBom };
    let created = await createNoteWith(bridge, workspace.workspaceId, rel, copy);
    for (let i = 2; !created.ok && created.error.code === "ALREADY_EXISTS" && i < 100; i += 1) {
      rel = joinRel(dir, `${stem} (copy ${i}).md`);
      created = await createNoteWith(bridge, workspace.workspaceId, rel, copy);
    }
    if (!created.ok) { errToast(created.error, "Couldn’t make a new note"); return; }
    syncFileIndex(workspaceIndex, workspace.workspaceId, rel, copy.content, created.result);
    bumpIndex();
    await openFile(rel);
    toast(`Copied to ${fileName(rel).replace(/\.md$/i, "")}.`);
  }, [workspace, layout, errToast, toast, bumpIndex, openFile]);

  // Connection down: dirty notes wait (state "Disconnected"). Back up: they leave the
  // waiting state and the autosave effect writes the queued edits.
  const setConnected = useCallback((connected: boolean) => {
    setLayout((l) => {
      let next = l;
      for (const d of Object.values(l.docs)) {
        if (connected && d.offline) next = markOffline(next, d.key, false);
        else if (!connected && d.dirty && !d.offline) next = markOffline(next, d.key, true);
      }
      return next;
    });
  }, []);

  const openCompare = useCallback(async (docKey: string) => {
    if (!workspace) return;
    const doc = layout.docs[docKey];
    const bridge = getBridge();
    if (!doc || !bridge) return;
    const res = await bridge.file.read(workspace.workspaceId, doc.relativePath);
    if (!res.ok) { errToast(res.error, "Couldn’t read the other version"); return; }
    setCompare({ docKey, mine: doc.content, theirs: res.result.content });
  }, [workspace, layout, errToast]);

  const restoreDeleted = useCallback(async (docKey: string) => {
    if (!workspace) return;
    const doc = layout.docs[docKey];
    const bridge = getBridge();
    if (!doc || !bridge) return;
    const created = await createNoteWith(bridge, workspace.workspaceId, doc.relativePath, doc);
    if (created.ok) {
      setLayout((l) => markSaved(l, docKey, created.result.hash, new Date().toLocaleTimeString()));
      syncFileIndex(workspaceIndex, workspace.workspaceId, doc.relativePath, doc.content, created.result);
      bumpIndex();
      toast("Note restored.");
      return;
    }
    if (created.error.code !== "ALREADY_EXISTS") { errToast(created.error, "Couldn’t restore the note"); return; }
    const fresh = await bridge.file.read(workspace.workspaceId, doc.relativePath);
    if (!fresh.ok) { errToast(fresh.error, "Couldn’t restore the note"); return; }
    const wrote = await bridge.file.write({ workspaceId: workspace.workspaceId, relativePath: doc.relativePath, content: doc.content, expectedHash: fresh.result.revision.hash, newlineStyle: doc.newlineStyle, hadBom: doc.hadBom });
    if (!wrote.ok) { errToast(wrote.error, "Couldn’t restore the note"); return; }
    setLayout((l) => markSaved(l, docKey, wrote.result.hash, new Date().toLocaleTimeString()));
    syncFileIndex(workspaceIndex, workspace.workspaceId, doc.relativePath, doc.content, wrote.result);
    bumpIndex();
    toast("Note restored.");
  }, [workspace, layout, errToast, toast, bumpIndex]);

  const titleToFileName = useCallback((title: string): string | null => {
    const base = title
      .trim()
      .replace(/[\\/:*?"<>|\0]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!base) return null;
    return `${base}.md`;
  }, []);

  const renameNoteTitle = useCallback(async (docKey: string, title: string): Promise<boolean> => {
    if (!workspace) return false;
    const target = layoutRef.current.docs[docKey];
    if (!target || target.loadError) return false;
    const newName = titleToFileName(title);
    if (!newName) return false;
    const oldDir = parentDir(target.relativePath);
    const newRel = joinRel(oldDir, newName);
    if (newRel === target.relativePath) return true;
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }, "Couldn’t rename the note"); return false; }
    const autoUpdateLinks = useSettingsStore.getState().settings.autoUpdateLinks;
    if (!(await askRename(workspace.workspaceId, target.relativePath, newRel, false, autoUpdateLinks))) return false;
    // Waits for a save of this note that is already running, then uses the
    // note as it is now.
    const session = sessionOf(target);
    return queue(session, async () => {
      const cur = docBySession(layoutRef.current, session);
      if (!cur) return false;
      if (cur.relativePath === newRel) return true;
      const res = await bridge.file.rename(workspace.workspaceId, cur.relativePath, newRel, { autoUpdateLinks });
      if (!res.ok) { errToast(res.error, "Couldn’t rename the note"); return false; }
      setLayout((l) => applyRename(l, workspace.workspaceId, cur.relativePath, newRel));
      workspaceIndex.move(workspace.workspaceId, cur.relativePath, newRel);
      bumpIndex();
      // The next note with the old name must not be offered this one's draft.
      safeDraftClear(workspace.workspaceId, cur.relativePath);
      const newKey = `${workspace.workspaceId}:${newRel}`;
      setRecovery((p) => {
        if (!(cur.key in p)) return p;
        const next = { ...p };
        next[newKey] = next[cur.key]!;
        delete next[cur.key];
        return next;
      });
      return true;
    });
  }, [workspace, queue, setLayout, titleToFileName, errToast, bumpIndex]);

  const closeTab = useCallback((key: string) => {
    // Dirty tabs are never silently discarded: flush the dirty buffer into
    // the EXISTING draft store first (P1-10 owns recovery; this only feeds
    // it — no second unsaved-content system). Closing still does NOT delete
    // drafts: a quit-with-dirty followed by restart must offer recovery.
    const doc = layout.docs[key];
    if (workspace && doc && doc.dirty && !doc.loadError && doc.revisionHash) {
      void safeRecoveryCapture({ workspaceId: workspace.workspaceId, relativePath: doc.relativePath, content: doc.content, reason: "close" });
      safeDraftPut({
        workspaceId: workspace.workspaceId,
        relativePath: doc.relativePath,
        baseRevisionHash: doc.revisionHash,
        content: doc.content,
      });
    }
    setLayout((l) => closeDocInPane(l, "main", key).layout);
    setCursor({ line: 1, col: 1 });
  }, [workspace, layout]);

  const togglePinnedTab = useCallback((key: string) => {
    setLayout((l) => togglePinned(l, key));
  }, []);

  // Discard-only close: no draft flush. Bulk/quit/crash keep closeTab's silent preserve.
  const closeTabWithoutPreserve = useCallback((key: string) => {
    setLayout((l) => closeDocInPane(l, "main", key).layout);
    setCursor({ line: 1, col: 1 });
  }, []);

  const reopenClosedTab = useCallback(async () => {
    const rel = layout.closedTabs[0];
    if (!rel) return;
    setLayout((l) => popClosedTab(l).layout);
    await openFile(rel);
  }, [layout.closedTabs, openFile]);

  /* ---------- crash-recovery drafts ---------- */
  // Debounced (750 ms): keystroke bursts collapse into one main-process
  // write. The indicator stays `Unsaved changes`-style dirty — a persisted
  // draft never displays `Saved`.
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (draftTimer.current) {
      clearTimeout(draftTimer.current);
      draftTimer.current = null;
    }
    if (!workspace || !activeTab || !activeTab.dirty || activeTab.loadError || !activeTab.revisionHash) return;
    const wsId = workspace.workspaceId;
    const rel = activeTab.relativePath;
    const content = activeTab.content;
    const base = activeTab.revisionHash;
    draftTimer.current = setTimeout(() => {
      draftTimer.current = null;
      safeDraftPut({ workspaceId: wsId, relativePath: rel, baseRevisionHash: base, content });
    }, 750);
    return () => {
      if (draftTimer.current) {
        clearTimeout(draftTimer.current);
        draftTimer.current = null;
      }
    };
  }, [workspace, activeTab?.key, activeTab?.content, activeTab?.dirty]);

  // Best effort: persist dirty tabs synchronously on unload (debounce may not have fired).
  useEffect(() => {
    const onUnload = (): void => {
      if (draftTimer.current) {
        clearTimeout(draftTimer.current);
        draftTimer.current = null;
      }
      if (workspace) {
        for (const doc of Object.values(layout.docs)) {
          if (doc.dirty && !doc.loadError && doc.revisionHash) {
            void safeRecoveryCapture({ workspaceId: workspace.workspaceId, relativePath: doc.relativePath, content: doc.content, reason: "shutdown" });
            safeDraftPut({
              workspaceId: workspace.workspaceId,
              relativePath: doc.relativePath,
              baseRevisionHash: doc.revisionHash,
              content: doc.content,
            });
          }
        }
      }
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [workspace, layout]);

  const restoreDraft = useCallback((key: string) => {
    const rec = recovery[key];
    if (!rec) return;
    setLayout((l) => replaceDocContent(l, key, rec.content));
  }, [recovery]);

  const discardDraft = useCallback((key: string) => {
    if (!workspace) return;
    const doc = layout.docs[key];
    if (doc) safeDraftClear(workspace.workspaceId, doc.relativePath);
    setRecovery((p) => {
      const next = { ...p };
      delete next[key];
      return next;
    });
  }, [workspace, layout]);

  const openHistory = useCallback(async (docKey?: string) => {
    if (!workspace) return;
    const doc = docKey ? layout.docs[docKey] : activeDoc(layout);
    if (!doc) return;
    setHistoryDialog({ docKey: doc.key, loading: true, error: null, snapshots: [] });
    try {
      const bridge = getBridge();
      if (!bridge) { setHistoryDialog({ docKey: doc.key, loading: false, error: "Desktop bridge unavailable.", snapshots: [] }); return; }
      const res = await bridge.recovery.list(workspace.workspaceId, doc.relativePath);
      if (!res.ok) {
        setHistoryDialog({ docKey: doc.key, loading: false, error: res.error.message, snapshots: [] });
        return;
      }
      setHistoryDialog({ docKey: doc.key, loading: false, error: null, snapshots: res.result });
    } catch (err) {
      setHistoryDialog({ docKey: doc.key, loading: false, error: String(err), snapshots: [] });
    }
  }, [workspace, layout]);

  const copyRecoverySnapshot = useCallback(async (snapshotId: string) => {
    if (!workspace) return;
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }, "Couldn’t copy this version"); return; }
    const res = await bridge.recovery.read(workspace.workspaceId, snapshotId);
    if (!res.ok) { errToast(res.error, "Couldn’t copy this version"); return; }
    await copyText(res.result.content);
  }, [workspace, errToast, copyText]);

  const readSnapshot = useCallback(async (snapshotId: string): Promise<string | null> => {
    if (!workspace) return null;
    const res = await getBridge()?.recovery.read(workspace.workspaceId, snapshotId);
    return res?.ok ? res.result.content : null;
  }, [workspace]);

  const copySnapshotToNewNote = useCallback(async (snapshotId: string) => {
    if (!historyDialog) return;
    const content = await readSnapshot(snapshotId);
    if (content === null) { toast("Couldn’t read that version.", "error"); return; }
    setHistoryDialog(null);
    await copyToNewNote(historyDialog.docKey, content);
  }, [historyDialog, readSnapshot, toast, copyToNewNote]);

  const restoreRecoverySnapshot = useCallback(async (snapshotId: string) => {
    if (!workspace || !historyDialog) return;
    const doc = layout.docs[historyDialog.docKey];
    if (!doc || doc.loadError) return;
    const made = historyDialog.snapshots.find((s) => s.snapshotId === snapshotId)?.createdAt;
    if (!await ask({
      title: "Restore this version?", confirm: "Restore this version",
      body: `${made ? `The version from ${new Date(made).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : "This version"} replaces what is in “${noteName(doc.relativePath)}” now. The text you have now goes to history first.`,
    })) return;
    const bridge = getBridge();
    if (!bridge) { errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." }, "Couldn’t restore this version"); return; }
    const res = await bridge.recovery.restore({
      workspaceId: workspace.workspaceId,
      relativePath: doc.relativePath,
      snapshotId,
      currentContent: doc.content,
      expectedHash: doc.revisionHash,
      newlineStyle: doc.newlineStyle,
      hadBom: doc.hadBom,
    });
    if (!res.ok) {
      if (res.error.code === "CONFLICT") setLayout((l) => markConflict(l, doc.key));
      errToast(res.error, "Couldn’t restore this version");
      return;
    }
    setLayout((l) => resolveDoc(l, doc.key, res.result.content, res.result.revision.hash));
    syncFileIndex(workspaceIndex, workspace.workspaceId, doc.relativePath, res.result.content, res.result.revision);
    bumpIndex();
    safeDraftClear(workspace.workspaceId, doc.relativePath);
    setRecovery((p) => {
      if (!(doc.key in p)) return p;
      const next = { ...p };
      delete next[doc.key];
      return next;
    });
    setHistoryDialog(null);
    toast("Version restored. The text from before is in the history.");
  }, [workspace, historyDialog, layout, errToast, toast, ask, bumpIndex]);

  const activateDocKey = useCallback((key: string) => {
    setLayout((l) => activateDoc(l, key));
    setCursor({ line: 1, col: 1 });
  }, []);

  const cycleTab = useCallback((forward: boolean) => {
    const keys = paneDocs(layout).map((d) => d.key);
    const cur = activeDoc(layout)?.key;
    if (keys.length < 2 || !cur) return;
    const i = keys.indexOf(cur);
    const n = keys[(i + (forward ? 1 : keys.length - 1)) % keys.length]!;
    setLayout((l) => activateDoc(l, n));
    setCursor({ line: 1, col: 1 });
  }, [layout]);

  const activateTabByIndex = useCallback((index: number) => {
    setLayout((l) => activateTabByIndexInLayout(l, index));
    setCursor({ line: 1, col: 1 });
  }, []);

  const reorderTabs = useCallback((from: string, to: string) => {
    setLayout((l) => reorderTabsInLayout(l, from, to));
  }, []);

  const renameEntryDocs = useCallback((workspaceId: string, oldRel: string, newRel: string) => {
    const oldKey = `${workspaceId}:${oldRel}`;
    const newKey = `${workspaceId}:${newRel}`;
    setLayout((l) => applyRename(l, workspaceId, oldRel, newRel));
    setRecovery((p) => {
      if (!(oldKey in p)) return p;
      const next = { ...p };
      next[newKey] = next[oldKey]!;
      delete next[oldKey];
      return next;
    });
  }, []);

  const removeEntryDocs = useCallback((workspaceId: string, entryRel: string) => {
    const prefix = `${workspaceId}:${entryRel}`;
    setLayout((l) => removeDocsForEntry(l, workspaceId, entryRel));
    setRecovery((p) => {
      let changed = false;
      const next = { ...p };
      for (const k of Object.keys(next)) {
        if (k === prefix || k.startsWith(`${prefix}/`)) { delete next[k]; changed = true; }
      }
      return changed ? next : p;
    });
  }, []);

  // Cursor reports come from the active pane's editor only (PaneView gates
  // with reportCursor); switching panes never steals keyboard focus.
  const handleCursor = useCallback((line: number, col: number) => {
    setCursor((p) => (p.line === line && p.col === col ? p : { line, col }));
  }, []);

  const reset = useCallback(() => {
    setLayout(() => createLayout());
    setCursor({ line: 1, col: 1 });
  }, []);

  const words = useMemo(() => countWords(activeTab?.content ?? ""), [activeTab?.content]);

  // Status save segment derives from the ACTIVE document: a conflict
  // elsewhere never poisons this indicator.
  const saveView: SaveView = !activeTab
    ? "clean"
    : activeTab.conflict
      ? "conflict"
      : activeTab.saving
        ? "saving"
        : activeTab.dirty
          ? "dirty"
          : activeTab.savedAt
            ? "saved"
            : "clean";

  const saveState = !activeTab ? "clean" as const : saveStateOf({
    dirty: activeTab.dirty, saving: activeTab.saving, conflict: activeTab.conflict,
    readOnly: activeTab.readOnly ?? false, deleted: activeTab.deleted ?? false, offline: activeTab.offline ?? false,
    failed: activeTab.saveError !== undefined,
  });

  return {
    layout, activeTab, cursor, words, saveView, saveState, compare, openCompare, closeCompare: () => setCompare(null), restoreDeleted,
    copyToNewNote, readSnapshot, copySnapshotToNewNote, setConnected, recovery, historyDialog,
    closeHistory: () => setHistoryDialog(null),
    openFile, onEdit, onEditorEdit, save, reloadFromDisk, reconcileExternalChange, keepMyVersion,
    renameNoteTitle, closeTab, closeTabWithoutPreserve, togglePinnedTab, reopenClosedTab,
    renameEntryDocs, removeEntryDocs,
    restoreDraft, discardDraft, openHistory, copyRecoverySnapshot, restoreRecoverySnapshot,
    activateDocKey, cycleTab, activateTabByIndex, reorderTabs,
    handleCursor, reset,
  };
}
