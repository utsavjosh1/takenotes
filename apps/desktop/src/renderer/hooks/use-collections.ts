/**
 * Step 6 Collections hook (renderer).
 * IO through the existing file boundary against
 * `.takenotes/collections/*.yaml`; writes carry expectedHash (CONFLICT
 * keeps both versions safe — local doc retained, error surfaced).
 * A missing directory means no collections yet, not an error.
 */
import { useCallback, useEffect, useState } from "react";
import { useAsk } from "@takenotes/ui/dom";
import type { WorkspaceInfo } from "@takenotes/contracts/ipc";
import {
  COLLECTIONS_DIR,
  addCollectionView as addViewPure,
  editCollectionText,
  emptyCollectionDoc,
  freeCollectionFile,
  parseCollectionDoc,
  removeCollectionView as removeViewPure,
  renameCollectionView as renameViewPure,
  serializeCollectionDoc,
  type CollectionDoc,
  type CollectionView,
} from "@takenotes/core/collections/store";
import { getBridge } from "../bridge";
import type { Notify } from "./use-notify";

export type CollectionFile = {
  /** Workspace-relative path of the definition file. */
  file: string;
  doc: CollectionDoc;
  revisionHash: string | null;
  /** The file has a mistake in it, so the app leaves it alone. */
  broken: boolean;
};

export type CollectionDetails = { name: string; query: string };

export type CollectionsApi = {
  files: CollectionFile[];
  loading: boolean;
  loadError: string | null;
  saving: boolean;
  reload: () => Promise<void>;
  /** Makes the file. Says what is wrong with the name, or gives the new file. */
  createCollection: (details: CollectionDetails) => Promise<{ file: string } | { problem: string } | null>;
  /** Changes the name and the search. Says what is wrong with the name; null when it could not be saved. */
  editCollection: (file: string, details: CollectionDetails) => Promise<{ file: string } | { problem: string } | null>;
  deleteCollection: (file: string) => Promise<void>;
  addView: (file: string, view: CollectionView) => Promise<void>;
  removeView: (file: string, viewName: string) => Promise<void>;
  renameView: (file: string, oldName: string, newName: string) => Promise<void>;
};

function stemOf(file: string): string {
  const base = file.slice(file.lastIndexOf("/") + 1);
  return base.endsWith(".yaml") ? base.slice(0, -5) : base;
}

const byName = (files: CollectionFile[]): CollectionFile[] => files.sort((a, b) => a.doc.name.localeCompare(b.doc.name, undefined, { numeric: true, sensitivity: "base" }));

export function useCollections(workspace: WorkspaceInfo | null, notify: Notify): CollectionsApi {
  const ask = useAsk();
  const { toast, errToast } = notify;
  const [files, setFiles] = useState<CollectionFile[]>([]);
  const [hashes, setHashes] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    if (!workspace) {
      setFiles([]);
      setHashes({});
      setLoadError(null);
      return;
    }
    setLoading(true);
    const bridge = getBridge();
    if (!bridge) {
      setLoading(false);
      setLoadError("Desktop bridge unavailable.");
      return;
    }
    const list = await bridge.directory.list(workspace.workspaceId, COLLECTIONS_DIR);
    if (!list.ok) {
      setLoading(false);
      // Missing dir = no collections yet (created on first use).
      if (list.error.code === "NOT_FOUND" || /not found/i.test(list.error.message)) {
        setFiles([]);
        setHashes({});
        setLoadError(null);
        return;
      }
      setLoadError(list.error.message);
      return;
    }
    const out: CollectionFile[] = [];
    const nextHashes: Record<string, string | null> = {};
    for (const e of list.result) {
      if (e.kind !== "file" || !e.relativePath.endsWith(".yaml")) continue;
      const read = await bridge.file.read(workspace.workspaceId, e.relativePath);
      if (!read.ok) continue;
      const { doc, errors } = parseCollectionDoc(read.result.content, stemOf(e.relativePath));
      const broken = editCollectionText(read.result.content, doc) === null;
      if (errors.length > 0 && !broken) toast(`Collection ${stemOf(e.relativePath)}: ${errors[0]}`);
      out.push({ file: e.relativePath, doc, revisionHash: read.result.revision.hash, broken });
      nextHashes[e.relativePath] = read.result.revision.hash;
    }
    setFiles(byName(out));
    setHashes(nextHashes);
    setLoading(false);
    setLoadError(null);
  }, [workspace, toast]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const writeFile = useCallback(
    async (file: string, doc: CollectionDoc, expectedHash: string | null, exists: boolean): Promise<boolean> => {
      const bridge = getBridge();
      if (!workspace || !bridge) {
        errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." });
        return false;
      }
      setSaving(true);
      try {
        const content = serializeCollectionDoc(doc);
        if (!exists || !expectedHash) {
          const created = await bridge.file.create(workspace.workspaceId, file);
          if (!created.ok) {
            if (created.error.code === "ALREADY_EXISTS") {
              toast("The collection was changed somewhere else. Reading it again.");
              await reload();
              return false;
            }
            errToast(created.error);
            return false;
          }
          const written = await bridge.file.write({
            workspaceId: workspace.workspaceId,
            relativePath: file,
            content,
            expectedHash: created.result.hash,
            newlineStyle: "lf",
            hadBom: false,
          });
          if (!written.ok) {
            errToast(written.error);
            return false;
          }
          setHashes((h) => ({ ...h, [file]: written.result.hash }));
        } else {
          const written = await bridge.file.write({
            workspaceId: workspace.workspaceId,
            relativePath: file,
            content,
            expectedHash,
            newlineStyle: "lf",
            hadBom: false,
          });
          if (!written.ok) {
            errToast(written.error);
            return false;
          }
          setHashes((h) => ({ ...h, [file]: written.result.hash }));
        }
        setFiles((fs) => byName(fs.map((f) => (f.file === file ? { ...f, doc } : f))));
        return true;
      } finally {
        setSaving(false);
      }
    },
    [workspace, errToast, toast, reload],
  );

  const nameProblem = useCallback((name: string, except: string | null): string | null => {
    if (!name.trim()) return "Give it a name.";
    const same = files.some((f) => f.file !== except && f.doc.name.toLowerCase() === name.trim().toLowerCase());
    return same ? "There is already a collection with this name." : null;
  }, [files]);

  const createCollection = useCallback(
    async ({ name, query }: CollectionDetails) => {
      const problem = nameProblem(name, null);
      if (problem) return { problem };
      const file = freeCollectionFile(name, files.map((f) => f.file));
      if (!file) return { problem: "Names can’t contain / \\ : * ? \" < > |." };
      const doc = emptyCollectionDoc(name, query);
      if (!await writeFile(file, doc, null, false)) return null;
      setFiles((fs) => byName([...fs, { file, doc, revisionHash: null, broken: false }]));
      return { file };
    },
    [files, nameProblem, writeFile],
  );

  const editCollection = useCallback(
    async (file: string, details: CollectionDetails) => {
      const problem = nameProblem(details.name, file);
      if (problem) return { problem };
      const bridge = getBridge();
      if (!workspace || !bridge) return null;
      // The file as it is now, so that nothing written there by hand is lost.
      const read = await bridge.file.read(workspace.workspaceId, file);
      if (!read.ok) { errToast(read.error, "Couldn’t save the collection"); return null; }
      const { content: before, revision, newlineStyle, hadBom } = read.result;
      const content = editCollectionText(before, details);
      if (content === null) { toast("The file of this collection has a mistake in it, so it was left as it is.", "error"); return null; }
      const written = await bridge.file.write({ workspaceId: workspace.workspaceId, relativePath: file, content, expectedHash: revision.hash, newlineStyle, hadBom });
      if (!written.ok) { errToast(written.error, "Couldn’t save the collection"); return null; }
      const { doc } = parseCollectionDoc(content, stemOf(file));
      setHashes((h) => ({ ...h, [file]: written.result.hash }));
      setFiles((fs) => byName(fs.map((f) => (f.file === file ? { file, doc, revisionHash: written.result.hash, broken: false } : f))));
      return { file };
    },
    [workspace, nameProblem, errToast, toast],
  );

  const deleteCollection = useCallback(
    async (file: string) => {
      const name = files.find((f) => f.file === file)?.doc.name ?? stemOf(file);
      if (!workspace) return;
      const bridge = getBridge();
      if (!bridge) {
        errToast({ code: "INTERNAL_ERROR", message: "Files can only be opened in the takenotes app." });
        return;
      }
      if (!await ask({
        title: "Delete this collection?", confirm: "Delete collection", destructive: true,
        body: `“${name}” goes away. The notes in it stay where they are.`,
      })) return;
      const res = await bridge.file.trash(workspace.workspaceId, file);
      if (!res.ok) {
        errToast(res.error);
        return;
      }
      setFiles((fs) => fs.filter((f) => f.file !== file));
    },
    [workspace, files, errToast, ask],
  );

  const saveDoc = useCallback(
    async (file: string, doc: CollectionDoc) => {
      const known = files.find((f) => f.file === file);
      await writeFile(file, doc, hashes[file] ?? known?.revisionHash ?? null, known?.revisionHash != null || hashes[file] != null);
    },
    [files, hashes, writeFile],
  );

  const mutateViews = useCallback(
    async (file: string, fn: (doc: CollectionDoc) => CollectionDoc) => {
      const known = files.find((f) => f.file === file);
      if (!known) return;
      if (known.broken) { toast("The file of this collection has a mistake in it, so it was left as it is.", "error"); return; }
      const next = fn(known.doc);
      if (next === known.doc) return;
      await saveDoc(file, next);
    },
    [files, saveDoc, toast],
  );

  const addView = useCallback((file: string, view: CollectionView) => mutateViews(file, (d) => addViewPure(d, view)), [mutateViews]);
  const removeView = useCallback((file: string, viewName: string) => mutateViews(file, (d) => removeViewPure(d, viewName)), [mutateViews]);
  const renameView = useCallback(
    (file: string, oldName: string, newName: string) => mutateViews(file, (d) => renameViewPure(d, oldName, newName)),
    [mutateViews],
  );

  return { files, loading, loadError, saving, reload, createCollection, editCollection, deleteCollection, addView, removeView, renameView };
}
