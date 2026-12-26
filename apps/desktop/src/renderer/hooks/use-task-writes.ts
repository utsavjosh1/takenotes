import { useCallback } from "react";
import type { WorkspaceInfo } from "@takenotes/contracts/ipc";
import type { CommandId } from "@takenotes/core/commands/registry";
import { resolveCreateTarget } from "@takenotes/core/explorer/sort";
import { getBridge } from "../bridge";
import type { NewTaskInput } from "../components/task-dialog";
import type { Settings } from "../components/types";
import { workspaceIndex } from "../index/workspace-index";
import { refreshWorkspaceFlow } from "../workspace-flows";
import type { DocumentsApi } from "./use-documents";
import type { FileTreeApi } from "./use-file-tree";
import type { Notify } from "./use-notify";
import type { SearchApi } from "./use-search";

export type TaskWritesApi = {
  captureTask: (input: NewTaskInput) => Promise<void>;
  rescheduleTask: (relativePath: string, line: number, targetDate: string) => Promise<void>;
  scheduleTaskAt: (relativePath: string, line: number, hour: number | null) => Promise<void>;
  toggleTask: (relativePath: string, line: number) => Promise<void>;
};

/** Every write that changes a task line in a note file. */
export function useTaskWrites({ workspace, docsApi, treeApi, searchApi, settings, todayKey, toast, bumpIndex, remember, closeTaskDialog }: {
  workspace: WorkspaceInfo | null;
  docsApi: DocumentsApi;
  treeApi: FileTreeApi;
  searchApi: SearchApi;
  settings: Settings;
  todayKey: string;
  toast: Notify["toast"];
  bumpIndex: () => void;
  remember: (id: CommandId) => void;
  closeTaskDialog: () => void;
}): TaskWritesApi {
  // Task capture (productivity step 2): append `- [ ] text @due(...)` to
  // today's Daily Note or Inbox.md per setting. The Daily Note is never
  // created silently — a missing one asks first. The append is a
  // read-then-write guarded by `expectedHash`, so a concurrent external
  // edit surfaces as CONFLICT instead of overwriting. No database: the
  // Markdown file stays authoritative and the index re-parses it.
  const captureTask = useCallback(async (input: NewTaskInput) => {
    const ws = workspace;
    const bridge = getBridge();
    if (!ws || !bridge) return;
    closeTaskDialog();
    const { formatTaskLine, appendTaskLine, INBOX_RELATIVE_PATH } = await import("@takenotes/core/productivity/tasks");
    if (input.kind === "note") {
      const stamp = new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", "");
      const target = resolveCreateTarget(`Capture ${stamp}`, treeApi.preferredNewNoteDir());
      if (!target.ok) { toast(target.error, "error"); return; }
      const created = await bridge.file.create(ws.workspaceId, target.rel);
      if (!created.ok) { toast(`Couldn't create ${target.rel}.`, "error"); return; }
      const body = `# Capture\n\n${input.text.replace(/\s+/g, " ").trim()}\n`;
      const wrote = await bridge.file.write({
        workspaceId: ws.workspaceId, relativePath: target.rel, content: body,
        expectedHash: created.result.hash, newlineStyle: "lf", hadBom: false,
      });
      if (!wrote.ok) { toast(`Couldn't save ${target.rel}.`, "error"); return; }
      workspaceIndex.upsert(ws.workspaceId, target.rel, body, wrote.result);
      bumpIndex();
      await refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, ws);
      await docsApi.openFile(target.rel);
      toast(`Saved as ${target.rel}.`);
      return;
    }
    let line: string;
    try {
      line = input.kind === "bullet" ? `- ${input.text.replace(/\s+/g, " ").trim()}` : formatTaskLine(input.text, input.due);
      if (input.scheduled && input.kind !== "bullet") line += ` @scheduled(${input.scheduled})`;
      if (!line.replace(/^- (\[ \] )?/, "")) throw new Error("empty");
    } catch {
      toast("Couldn't save: invalid text or due date.", "error");
      return;
    }
    let rel = INBOX_RELATIVE_PATH;
    let base: { content: string; hash: string; newlineStyle: "lf" | "crlf"; hadBom: boolean } | null = null;
    let createdNew = false;
    if ((input.target ?? settings.taskCaptureTarget) === "daily") {
      const info = await bridge.daily.getToday(ws.workspaceId);
      if (!info.ok) { toast(`Couldn't find today's Daily Note.`, "error"); return; }
      rel = info.result.relativePath;
      if (!info.result.exists) {
        if (!window.confirm(`Today's Daily Note doesn't exist at ${rel}. Create it now?`)) return;
        const created = await bridge.daily.createToday(ws.workspaceId);
        if (!created.ok) { toast(`Couldn't create ${rel}.`, "error"); return; }
        base = { content: created.result.content, hash: created.result.revision.hash, newlineStyle: "lf", hadBom: false };
        createdNew = true;
        workspaceIndex.upsert(ws.workspaceId, rel, created.result.content, created.result.revision);
        bumpIndex();
      }
    }
    if (!base) {
      const read = await bridge.file.read(ws.workspaceId, rel);
      if (!read.ok) {
        if (read.error.code === "NOT_FOUND" && rel === INBOX_RELATIVE_PATH) {
          const created = await bridge.file.create(ws.workspaceId, rel);
          if (!created.ok) { toast(`Couldn't create ${rel}.`, "error"); return; }
          base = { content: "", hash: created.result.hash, newlineStyle: "lf", hadBom: false };
          createdNew = true;
        } else {
          toast(`Couldn't open ${rel}.`, "error");
          return;
        }
      } else {
        base = { content: read.result.content, hash: read.result.revision.hash, newlineStyle: read.result.newlineStyle, hadBom: read.result.hadBom };
      }
    }
    const next = appendTaskLine(base.content, line);
    const written = await bridge.file.write({
      workspaceId: ws.workspaceId, relativePath: rel, content: next,
      expectedHash: base.hash, newlineStyle: base.newlineStyle, hadBom: base.hadBom,
    });
    if (!written.ok) {
      if (written.error.code === "CONFLICT") toast(`${rel} changed on disk — task NOT appended. Try again.`, "error");
      else toast(`Couldn't append to ${rel}.`, "error");
      return;
    }
    workspaceIndex.upsert(ws.workspaceId, rel, next, written.result);
    bumpIndex();
    if (createdNew) { void treeApi.refresh(ws); void treeApi.rebuild(ws); }
    void docsApi.reconcileExternalChange(rel);
    remember("task.new");
    toast(input.kind === "bullet" ? `Captured to ${rel}.` : `Task added to ${rel}.`);
  }, [workspace, settings.taskCaptureTarget, toast, remember, bumpIndex, treeApi, docsApi, searchApi]);

  // Calendar drag (productivity step 4): dropping a task on a day rewrites
  // only its `@scheduled` token — never `@due`, never anything else. The
  // write rides the same `expectedHash` guard as saves and capture, so a
  // concurrent edit surfaces as CONFLICT instead of overwriting. The line
  // is re-read fresh (1-based) and must still be a checkbox; stale drops
  // bail out with a toast instead of touching the file.
  const rescheduleTask = useCallback(async (relativePath: string, line: number, targetDate: string) => {
    const ws = workspace;
    const bridge = getBridge();
    if (!ws || !bridge) return;
    const { rewriteScheduledToken } = await import("@takenotes/core/productivity/calendar");
    const read = await bridge.file.read(ws.workspaceId, relativePath);
    if (!read.ok) { toast(`Couldn't open ${relativePath}.`, "error"); return; }
    const newline = read.result.content.includes("\r\n") ? "\r\n" : "\n";
    const lines = read.result.content.split(newline);
    const current = lines[line - 1];
    if (current === undefined || !/^\s*(?:>\s*)*([-*+]|\d+[.)])\s+\[[ xX]\]/.test(current)) {
      toast("That task moved — refresh and try again.", "error");
      return;
    }
    let nextLine: string;
    try {
      nextLine = rewriteScheduledToken(current, targetDate);
    } catch {
      toast("Couldn't move the task: invalid date.", "error");
      return;
    }
    if (nextLine === current) return;
    lines[line - 1] = nextLine;
    const next = lines.join(newline);
    const written = await bridge.file.write({
      workspaceId: ws.workspaceId, relativePath, content: next,
      expectedHash: read.result.revision.hash, newlineStyle: read.result.newlineStyle, hadBom: read.result.hadBom,
    });
    if (!written.ok) {
      if (written.error.code === "CONFLICT") toast(`${relativePath} changed on disk — drop NOT applied. Try again.`, "error");
      else toast(`Couldn't move the task.`, "error");
      return;
    }
    workspaceIndex.upsert(ws.workspaceId, relativePath, next, written.result);
    bumpIndex();
    void docsApi.reconcileExternalChange(relativePath);
  }, [workspace, toast, bumpIndex, docsApi]);

  // Timeline drops (Today page): set `@scheduled` to an hour today, or clear
  // it. Same guarded write as reschedule/toggle: fresh read, checkbox-line
  // check, expectedHash, so a concurrent edit surfaces instead of clobbering.
  const scheduleTaskAt = useCallback(async (relativePath: string, line: number, hour: number | null) => {
    const ws = workspace;
    const bridge = getBridge();
    if (!ws || !bridge) return;
    const { rewriteScheduledHour, removeScheduledToken } = await import("@takenotes/core/productivity/calendar");
    const read = await bridge.file.read(ws.workspaceId, relativePath);
    if (!read.ok) { toast(`Couldn't open ${relativePath}.`, "error"); return; }
    const newline = read.result.content.includes("\r\n") ? "\r\n" : "\n";
    const lines = read.result.content.split(newline);
    const current = lines[line - 1];
    if (current === undefined || !/^\s*(?:>\s*)*([-*+]|\d+[.)])\s+\[[ xX]\]/.test(current)) {
      toast("That task moved — refresh and try again.", "error");
      return;
    }
    let nextLine: string;
    try {
      nextLine = hour === null ? removeScheduledToken(current) : rewriteScheduledHour(current, todayKey, hour);
    } catch {
      toast("Couldn't schedule the task.", "error");
      return;
    }
    if (nextLine === current) return;
    lines[line - 1] = nextLine;
    const next = lines.join(newline);
    const written = await bridge.file.write({
      workspaceId: ws.workspaceId, relativePath, content: next,
      expectedHash: read.result.revision.hash, newlineStyle: read.result.newlineStyle, hadBom: read.result.hadBom,
    });
    if (!written.ok) {
      toast(written.error.code === "CONFLICT" ? `${relativePath} changed on disk — nothing was changed. Try again.` : "Couldn't schedule the task.", "error");
      return;
    }
    workspaceIndex.upsert(ws.workspaceId, relativePath, next, written.result);
    bumpIndex();
    void docsApi.reconcileExternalChange(relativePath);
    toast(hour === null ? "Unscheduled. @due is unchanged." : `Scheduled for ${hour > 12 ? hour - 12 : hour}:00 ${hour >= 12 ? "PM" : "AM"}. @due is unchanged.`);
  }, [workspace, todayKey, toast, bumpIndex, docsApi]);

  const toggleTask = useCallback(async (relativePath: string, line: number) => {
    const ws = workspace;
    const bridge = getBridge();
    if (!ws || !bridge) return;
    const read = await bridge.file.read(ws.workspaceId, relativePath);
    if (!read.ok) { toast(`Couldn't open ${relativePath}.`, "error"); return; }
    const newline = read.result.content.includes("\r\n") ? "\r\n" : "\n";
    const lines = read.result.content.split(newline);
    const current = lines[line - 1];
    const box = current === undefined ? null : /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/.exec(current);
    if (current === undefined || !box) { toast("That task moved — refresh and try again.", "error"); return; }
    lines[line - 1] = current.replace(/\[[ xX]\]/, box[2] === " " ? "[x]" : "[ ]");
    const next = lines.join(newline);
    const written = await bridge.file.write({
      workspaceId: ws.workspaceId, relativePath, content: next,
      expectedHash: read.result.revision.hash, newlineStyle: read.result.newlineStyle, hadBom: read.result.hadBom,
    });
    if (!written.ok) {
      toast(written.error.code === "CONFLICT" ? `${relativePath} changed on disk — nothing was changed. Try again.` : "Couldn't update the task.", "error");
      return;
    }
    workspaceIndex.upsert(ws.workspaceId, relativePath, next, written.result);
    bumpIndex();
    void docsApi.reconcileExternalChange(relativePath);
  }, [workspace, toast, bumpIndex, docsApi]);

  return { captureTask, rescheduleTask, scheduleTaskAt, toggleTask };
}
