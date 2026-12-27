import { useCallback, useEffect } from "react";
import type { WorkspaceInfo } from "@takenotes/contracts/ipc";
import {
  attachmentFileName,
  buildAttachmentLink,
  classifyAttachment,
  pastedFileName,
  resolveAttachmentDir,
} from "@takenotes/core/attachments/import";
import { uniqueCopyName } from "@takenotes/core/explorer/sort";
import { getBridge } from "../bridge";
import type { Settings } from "../components/types";
import { workspaceIndex } from "../index/workspace-index";
import { arrayBufferToBase64, refreshWorkspaceFlow } from "../workspace-flows";
import type { DocumentsApi } from "./use-documents";
import type { FileTreeApi } from "./use-file-tree";
import type { Notify } from "./use-notify";
import type { SearchApi } from "./use-search";

/** Note-class files (imported as notes, never as attachments). */
export const NOTE_FILE_RE = /\.(md|markdown|txt)$/i;

/** MIME subtype for fallback paste names (`image/png` → `png`). */
function mimeExt(mime: string): string {
  return (mime.split("/")[1]?.split(";")[0]?.split("+")[0] ?? "").replace(/[^a-z0-9]/gi, "");
}

export type FileImportApi = {
  importNoteFiles: (files: File[], dir: string) => Promise<string[]>;
  importAttachmentFiles: (files: File[], notePath: string) => Promise<string[]>;
  importEditorFiles: (files: File[], notePath: string) => Promise<void>;
};

/** Files that arrive by drop, paste or the image picker. */
export function useFileImport({ workspace, docsApi, treeApi, searchApi, settings, toast, bumpIndex }: {
  workspace: WorkspaceInfo | null;
  docsApi: DocumentsApi;
  treeApi: FileTreeApi;
  searchApi: SearchApi;
  settings: Settings;
  toast: Notify["toast"];
  bumpIndex: () => void;
}): FileImportApi {
  // Note-file import (Step 2 copy-in, shared by sidebar and editor drops):
  // markdown/text files land in `dir` with `name 1.md` collision
  // increment, never overwritten or moved. Returns created rels so editor
  // drops can link them; sidebar drops ignore the return.
  const importNoteFiles = useCallback(async (files: File[], dir: string): Promise<string[]> => {
    const ws = workspace;
    const bridge = getBridge();
    if (!ws || !bridge) { toast("Files can only be opened in the takenotes app.", "error"); return []; }
    const existing = new Set(treeApi.allFiles.map((f) => f.relativePath.toLowerCase()));
    const created: string[] = [];
    let imported = 0;
    for (const file of Array.from(files)) {
      const prefix = dir ? `${dir}/`.toLowerCase() : "";
      const siblings = new Set(
        [...existing]
          .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"))
          .map((p) => p.slice(prefix.length)),
      );
      const name = uniqueCopyName(file.name.replace(/\.[^.]+$/, ".md"), siblings);
      const rel = dir ? `${dir}/${name}` : name;
      const made = await bridge.file.create(ws.workspaceId, rel);
      if (!made.ok) { toast(`Couldn’t import “${file.name}”.`, "error"); continue; }
      const content = await file.text();
      const written = await bridge.file.write({ workspaceId: ws.workspaceId, relativePath: rel, content, expectedHash: made.result.hash, newlineStyle: "lf", hadBom: false });
      if (!written.ok) { toast(`Couldn’t import “${file.name}”.`, "error"); continue; }
      workspaceIndex.upsert(ws.workspaceId, rel, content, written.result);
      existing.add(rel.toLowerCase());
      created.push(rel);
      imported++;
    }
    if (imported > 0) {
      bumpIndex();
      await refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, ws);
    }
    return created;
  }, [workspace, treeApi, searchApi, toast, bumpIndex]);

  // Attachment import (Step 4): pasted/dropped files land per the
  // attachment location setting with `name 1.ext` collision increment.
  // Binaries never touch the document index (tree refresh only — the
  // index build skips non-note classes). Returns insertion texts for
  // editor drops/pastes; sidebar drops ignore them.
  const importAttachmentFiles = useCallback(async (files: File[], notePath: string): Promise<string[]> => {
    const ws = workspace;
    const bridge = getBridge();
    if (!ws || !bridge) { toast("Files can only be opened in the takenotes app.", "error"); return []; }
    const links: string[] = [];
    const existing = new Set([...treeApi.allFiles, ...(treeApi.allPictures ?? [])].map((f) => f.relativePath.toLowerCase()));
    let imported = 0;
    let skipped = 0;
    for (const file of Array.from(files)) {
      // Unnamed clipboard items (screenshots) fall back to timestamped names.
      const rawName = file.name || pastedFileName(mimeExt(file.type));
      // A dropped name can never escape: basename only, main validates.
      const base = rawName.replace(/\\/g, "/").split("/").pop()?.trim() || pastedFileName(mimeExt(file.type));
      const kind = classifyAttachment(base);
      if (kind === "unsupported" && settings.attachmentUnsupported === "skip") { skipped++; continue; }
      const dir = resolveAttachmentDir(settings.attachmentLocation, settings.attachmentFolder, notePath);
      if (dir === null) { toast(`The attachments folder “${settings.attachmentFolder}” can’t be used. Change it in Settings.`, "error"); continue; }
      const prefix = dir ? `${dir}/`.toLowerCase() : "";
      const siblingsOf = (): Set<string> => new Set(
        [...existing]
          .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"))
          .map((p) => p.slice(prefix.length)),
      );
      let bytes: ArrayBuffer;
      try {
        bytes = await file.arrayBuffer();
      } catch {
        toast(`Couldn’t read “${base}”.`, "error");
        continue;
      }
      if (bytes.byteLength === 0) { toast(`“${base}” is empty, so it was left out.`, "error"); continue; }
      const base64 = arrayBufferToBase64(bytes);
      // No-clobber retry: a raced name picks the next `name 1.ext`.
      const sib = siblingsOf();
      let name = attachmentFileName(base, sib);
      let rel = dir ? `${dir}/${name}` : name;
      let res = await bridge.file.importBinary({ workspaceId: ws.workspaceId, relativePath: rel, base64 });
      for (let attempt = 0; attempt < 3 && !res.ok && res.error.code === "ALREADY_EXISTS"; attempt++) {
        sib.add(name.toLowerCase());
        existing.add(rel.toLowerCase());
        name = attachmentFileName(base, sib);
        rel = dir ? `${dir}/${name}` : name;
        res = await bridge.file.importBinary({ workspaceId: ws.workspaceId, relativePath: rel, base64 });
      }
      if (!res.ok) {
        toast(res.error.code === "TOO_LARGE" ? `"${base}" is too large to import (over 100 MiB).` : `Couldn’t import “${base}”.`, "error");
        continue;
      }
      existing.add(rel.toLowerCase());
      imported++;
      const link = buildAttachmentLink(rel, notePath, settings.linkFormat, settings.useWikilinks, kind, settings.attachmentUnsupported);
      if (link) links.push(link);
    }
    if (imported > 0) {
      bumpIndex();
      await refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, ws);
    }
    if (skipped > 0) toast(`${skipped === 1 ? "One file was" : `${skipped} files were`} left out. takenotes can’t open ${skipped === 1 ? "that kind" : "those kinds"} of file.`, "error");
    return links;
  }, [workspace, treeApi, searchApi, settings.attachmentLocation, settings.attachmentFolder, settings.attachmentUnsupported, settings.linkFormat, settings.useWikilinks, toast, bumpIndex]);

  // Editor drop/paste: note files import + link at the cursor; everything
  // else imports per the attachment policy + embeds at the cursor.
  // (The cursor usually sits at the drop point — mousedown precedes drop.)
  const importEditorFiles = useCallback(async (files: File[], notePath: string) => {
    const dir = treeApi.preferredNewNoteDir();
    const notes = files.filter((f) => NOTE_FILE_RE.test(f.name));
    const rest = files.filter((f) => !NOTE_FILE_RE.test(f.name));
    if (notes.length > 0) {
      const rels = await importNoteFiles(notes, dir);
      // Raw rels: the insert-link handler wraps `[[…]]` itself (same as
      // internal tree drags, extension included).
      for (const rel of rels) {
        window.dispatchEvent(new CustomEvent("takenotes:insert-link", { detail: rel }));
      }
    }
    if (rest.length > 0) {
      const links = await importAttachmentFiles(rest, notePath);
      if (links.length > 0) {
        window.dispatchEvent(new CustomEvent("takenotes:insert-attachment-text", { detail: links.join("\n") }));
      }
    }
  }, [importNoteFiles, importAttachmentFiles, treeApi]);

  // "/ Image…" opens a file picker; the picked image is imported like a drop.
  useEffect(() => {
    const onPick = (): void => {
      const doc = docsApi.activeTab;
      if (!doc) return;
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.multiple = true;
      input.onchange = () => {
        const files = Array.from(input.files ?? []);
        if (files.length === 0) return;
        void importAttachmentFiles(files, doc.relativePath).then((links) => {
          if (links.length > 0) window.dispatchEvent(new CustomEvent("takenotes:insert-attachment-text", { detail: links.join("\n") }));
        });
      };
      input.click();
    };
    window.addEventListener("takenotes:pick-image", onPick);
    return () => window.removeEventListener("takenotes:pick-image", onPick);
  }, [docsApi.activeTab, importAttachmentFiles]);

  return { importNoteFiles, importAttachmentFiles, importEditorFiles };
}
