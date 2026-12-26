import { useCallback, useEffect } from "react";
import { noteName } from "../components/types";
import type { WorkspaceInfo } from "@takenotes/contracts/ipc";
import { lineForBlockId, lineForHeadingFragment } from "@takenotes/core/outline/extract";
import type { ParsedTakenotesUri } from "@takenotes/core/uri/parse";
import { getBridge } from "../bridge";
import { syncFileIndex, workspaceIndex } from "../index/workspace-index";
import { refreshWorkspaceFlow } from "../workspace-flows";
import type { DocumentsApi } from "./use-documents";
import type { FileTreeApi } from "./use-file-tree";
import type { Notify } from "./use-notify";
import type { SearchApi } from "./use-search";

export function useUriActions({ workspace, docsApi, docsRef, treeApi, searchApi, toast, bumpIndex, runSearchQuery, followLink, gotoLine }: {
  workspace: WorkspaceInfo | null;
  docsApi: DocumentsApi;
  /** The newest documents state, for reads that follow an await. */
  docsRef: { readonly current: DocumentsApi | null };
  treeApi: FileTreeApi;
  searchApi: SearchApi;
  toast: Notify["toast"];
  bumpIndex: () => void;
  runSearchQuery: (query: string) => void;
  followLink: (target: string, fromPath: string) => Promise<void>;
  gotoLine: (line: number) => void;
}): void {
  // Step 8 URI actions (`takenotes://open/new/daily/search`): external
  // entry points onto the open workspace. Guardrails (main/uri/handler):
  // no workspace → notice, never auto-open; `open` never creates
  // (openFile toasts honestly on missing files); `daily` skips the
  // in-app create confirm because the URI caller cannot click it — the
  // fixed Daily path plus the ordinary revision-tracked pipeline are the
  // guardrails. `x-success`/`x-error` are opaque echoes, never opened.
  const handleUriAction = useCallback(async (delivery: { ok: boolean; raw: string; payload: unknown }) => {
    const ws = workspace;
    const bridge = getBridge();
    if (!ws || !bridge) { toast("Open a workspace first, then try the link again.", "error"); return; }
    if (!delivery.ok) {
      const message = (delivery.payload as { message?: string } | null)?.message ?? "Malformed link.";
      toast(`Couldn’t open that link. ${message}`, "error");
      return;
    }
    const uri = delivery.payload as ParsedTakenotesUri;
    const failEcho = uri.errorEcho ? ` (${uri.errorEcho})` : "";
    if (uri.action.action === "open") {
      const { path, heading, block } = uri.action;
      if (!path) { toast("That link doesn’t name a note.", "error"); return; }
      await docsApi.openFile(path);
      await treeApi.reveal(path);
      if (heading ?? block) {
        const tab = docsRef.current?.activeTab ?? null;
        const content = tab && tab.relativePath === path && !tab.loadError ? tab.content : null;
        const line = content
          ? (heading ? lineForHeadingFragment(content, heading) : lineForBlockId(content, block ?? ""))
          : null;
        if (line) gotoLine(line);
        else toast(`“${noteName(path)}” is open, but the heading in the link isn’t there.${failEcho}`, "error");
      }
      return;
    }
    if (uri.action.action === "search") { runSearchQuery(uri.action.query); return; }
    if (uri.action.action === "daily") {
      const info = await bridge.daily.getToday(ws.workspaceId);
      if (!info.ok) { toast(`Couldn’t open today’s note. ${info.error.message}${failEcho}`, "error"); return; }
      if (info.result.exists) {
        await docsApi.openFile(info.result.relativePath);
        await treeApi.reveal(info.result.relativePath);
        return;
      }
      const created = await bridge.daily.createToday(ws.workspaceId);
      if (!created.ok) { toast(`Couldn’t create today’s note. ${created.error.message}${failEcho}`, "error"); return; }
      workspaceIndex.upsert(ws.workspaceId, created.result.relativePath, created.result.content, created.result.revision);
      bumpIndex();
      await treeApi.refresh(ws);
      await treeApi.rebuild(ws);
      await docsApi.openFile(created.result.relativePath);
      return;
    }
    // `new`: explicit path wins; otherwise the name resolves exactly like
    // a `[[link]]` (creation-path-from-link honored); bare `new` mints an
    // untitled note. Content is written only to files this action created —
    // an existing file opens untouched and says so.
    const content = uri.action.content ?? "";
    const openCreated = async (rel: string): Promise<void> => {
      if (content) {
        const read = await bridge.file.read(ws.workspaceId, rel);
        if (read.ok) {
          const written = await bridge.file.write({
            workspaceId: ws.workspaceId, relativePath: rel, content,
            expectedHash: read.result.revision.hash,
            newlineStyle: read.result.newlineStyle, hadBom: read.result.hadBom,
          });
          if (written.ok) {
            syncFileIndex(workspaceIndex, ws.workspaceId, rel, content, written.result);
            bumpIndex();
          }
        }
      }
      await refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, ws);
      await docsApi.openFile(rel);
      await treeApi.reveal(rel);
    };
    if (uri.action.path) {
      const created = await bridge.file.create(ws.workspaceId, uri.action.path);
      if (!created.ok) {
        if (created.error.code === "ALREADY_EXISTS") {
          await docsApi.openFile(uri.action.path);
          await treeApi.reveal(uri.action.path);
          if (content) toast(`“${noteName(uri.action.path)}” already exists, so nothing was written.`, "error");
        } else {
          toast(`Couldn’t create “${noteName(uri.action.path)}”. ${created.error.message}${failEcho}`, "error");
        }
        return;
      }
      await openCreated(uri.action.path);
      return;
    }
    if (uri.action.name) {
      await followLink(uri.action.name, "");
      if (content) {
        const tab = docsRef.current?.activeTab ?? null;
        if (tab && !tab.loadError) {
          const written = await bridge.file.write({
            workspaceId: ws.workspaceId, relativePath: tab.relativePath, content,
            expectedHash: tab.revisionHash, newlineStyle: tab.newlineStyle, hadBom: tab.hadBom,
          });
          if (written.ok) {
            syncFileIndex(workspaceIndex, ws.workspaceId, tab.relativePath, content, written.result);
            bumpIndex();
            await docsApi.reconcileExternalChange(tab.relativePath);
          }
        }
      }
      return;
    }
    await treeApi.createUntitledNote();
    if (content) {
      const tab = docsRef.current?.activeTab ?? null;
      if (tab && !tab.loadError) {
        const written = await bridge.file.write({
          workspaceId: ws.workspaceId, relativePath: tab.relativePath, content,
          expectedHash: tab.revisionHash, newlineStyle: tab.newlineStyle, hadBom: tab.hadBom,
        });
        if (written.ok) {
          syncFileIndex(workspaceIndex, ws.workspaceId, tab.relativePath, content, written.result);
          bumpIndex();
          await docsApi.reconcileExternalChange(tab.relativePath);
        }
      }
    }
  }, [workspace, treeApi, docsApi, searchApi, runSearchQuery, followLink, gotoLine, bumpIndex, toast]);

  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    return bridge.events.onUriAction((delivery) => { void handleUriAction(delivery); });
  }, [handleUriAction]);
}
