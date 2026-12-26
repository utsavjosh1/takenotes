import { useCallback } from "react";
import { useAsk } from "@takenotes/ui/dom";
import type { WorkspaceInfo } from "@takenotes/contracts/ipc";
import type { CommandId } from "@takenotes/core/commands/registry";
import { resolveCreateTarget } from "@takenotes/core/explorer/sort";
import { classifySaveFailure } from "@takenotes/core/save/decisions";
import { getBridge } from "../bridge";
import type { NewTaskInput } from "../components/task-dialog";
import { fileName, noteName, type Settings } from "../components/types";
import { CREATE_TODAY } from "../questions";
import { workspaceIndex } from "../index/workspace-index";
import { refreshWorkspaceFlow } from "../workspace-flows";
import type { DocumentsApi } from "./use-documents";
import type { FileTreeApi } from "./use-file-tree";
import type { Notify } from "./use-notify";
import type { SearchApi } from "./use-search";

/** A day, with or without an hour. `null` takes the task off the plan. */
export type TaskPlan = { date: string; hour?: number } | null;

export type TaskWritesApi = {
  captureTask: (input: NewTaskInput) => Promise<boolean>;
  rescheduleTask: (relativePath: string, line: number, targetDate: string) => Promise<void>;
  planTask: (relativePath: string, line: number, plan: TaskPlan) => Promise<void>;
  toggleTask: (relativePath: string, line: number) => Promise<void>;
};

/** Every write that changes a task line in a note file. */
export function useTaskWrites({ workspace, docsApi, treeApi, searchApi, settings, toast, bumpIndex, remember }: {
  workspace: WorkspaceInfo | null;
  docsApi: DocumentsApi;
  treeApi: FileTreeApi;
  searchApi: SearchApi;
  settings: Settings;
  toast: Notify["toast"];
  bumpIndex: () => void;
  remember: (id: CommandId) => void;
}): TaskWritesApi {
  const ask = useAsk();
  // Task capture (productivity step 2): append `- [ ] text @due(...)` to
  // today's Daily Note or Inbox.md per setting. The Daily Note is never
  // created silently — a missing one asks first. The append is a
  // read-then-write guarded by `expectedHash`, so a concurrent external
  // edit surfaces as CONFLICT instead of overwriting. No database: the
  // Markdown file stays authoritative and the index re-parses it.
  // False means nothing was added, so the dialog keeps what was typed.
  const captureTask = useCallback(async (input: NewTaskInput): Promise<boolean> => {
    const ws = workspace;
    const bridge = getBridge();
    if (!ws || !bridge) return false;
    const { formatTaskLine, appendTaskLine, INBOX_RELATIVE_PATH } = await import("@takenotes/core/productivity/tasks");
    if (input.kind === "note") {
      const stamp = new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", "");
      const target = resolveCreateTarget(`Capture ${stamp}`, treeApi.preferredNewNoteDir());
      if (!target.ok) { toast(target.error, "error"); return false; }
      const created = await bridge.file.create(ws.workspaceId, target.rel);
      if (!created.ok) { toast(`Couldn’t create “${noteName(target.rel)}”.`, "error"); return false; }
      const body = `# Capture\n\n${input.text.replace(/\s+/g, " ").trim()}\n`;
      const wrote = await bridge.file.write({
        workspaceId: ws.workspaceId, relativePath: target.rel, content: body,
        expectedHash: created.result.hash, newlineStyle: "lf", hadBom: false,
      });
      if (!wrote.ok) { toast(`Couldn’t save “${noteName(target.rel)}”.`, "error"); return false; }
      workspaceIndex.upsert(ws.workspaceId, target.rel, body, wrote.result);
      bumpIndex();
      await refreshWorkspaceFlow({ tree: treeApi, search: searchApi }, ws);
      await docsApi.openFile(target.rel);
      toast(`Note “${noteName(target.rel)}” created.`);
      return true;
    }
    let line: string;
    try {
      line = input.kind === "bullet" ? `- ${input.text.replace(/\s+/g, " ").trim()}` : formatTaskLine(input.text, input.due);
      if (input.scheduled && input.kind !== "bullet") line += ` @scheduled(${input.scheduled})`;
      if (!line.replace(/^- (\[ \] )?/, "")) throw new Error("empty");
    } catch {
      toast("That due date isn’t a day. Pick another one.", "error");
      return false;
    }
    let rel = INBOX_RELATIVE_PATH;
    let base: { content: string; hash: string; newlineStyle: "lf" | "crlf"; hadBom: boolean } | null = null;
    let createdNew = false;
    if ((input.target ?? settings.taskCaptureTarget) === "daily") {
      const info = await bridge.daily.getToday(ws.workspaceId);
      if (!info.ok) { toast("Couldn’t find today’s note.", "error"); return false; }
      rel = info.result.relativePath;
      if (!info.result.exists) {
        if (!await ask(CREATE_TODAY)) return false;
        const created = await bridge.daily.createToday(ws.workspaceId);
        if (!created.ok) { toast(`Couldn’t create “${noteName(rel)}”.`, "error"); return false; }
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
          if (!created.ok) { toast(`Couldn’t create “${noteName(rel)}”.`, "error"); return false; }
          base = { content: "", hash: created.result.hash, newlineStyle: "lf", hadBom: false };
          createdNew = true;
        } else {
          toast(`Couldn’t open “${noteName(rel)}”.`, "error");
          return false;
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
      if (written.error.code === "CONFLICT") toast(`“${noteName(rel)}” was changed somewhere else, so nothing was added. Try again.`, "error");
      else toast(`Couldn’t add to “${noteName(rel)}”.`, "error");
      return false;
    }
    workspaceIndex.upsert(ws.workspaceId, rel, next, written.result);
    bumpIndex();
    if (createdNew) { void treeApi.refresh(ws); void treeApi.rebuild(ws); }
    void docsApi.reconcileExternalChange(rel);
    remember("task.new");
    toast(input.kind === "bullet" ? `Added to “${noteName(rel)}”.` : `Task added to “${noteName(rel)}”.`);
    return true;
  }, [workspace, ask, settings.taskCaptureTarget, toast, remember, bumpIndex, treeApi, docsApi, searchApi]);

  // Every change to an existing task line goes through here: read the file
  // fresh, check that the line is still a task, change that one line, and
  // write against the hash that was read. A change made elsewhere in the
  // meantime is reported, never overwritten.
  const rewriteTask = useCallback(async (relativePath: string, line: number, change: (current: string) => string, failed: string): Promise<boolean> => {
    const ws = workspace;
    const bridge = getBridge();
    if (!ws || !bridge) return false;
    const name = fileName(relativePath);
    const read = await bridge.file.read(ws.workspaceId, relativePath);
    if (!read.ok) { toast(`Couldn’t open ${name}.`, "error"); return false; }
    const newline = read.result.content.includes("\r\n") ? "\r\n" : "\n";
    const lines = read.result.content.split(newline);
    const current = lines[line - 1];
    if (current === undefined || !/^\s*(?:>\s*)*([-*+]|\d+[.)])\s+\[[ xX]\]/.test(current)) {
      toast("That task has moved in its note. Open the note to change it.", "error");
      return false;
    }
    let nextLine: string;
    try {
      nextLine = change(current);
    } catch {
      toast(failed, "error");
      return false;
    }
    if (nextLine === current) return false;
    lines[line - 1] = nextLine;
    const next = lines.join(newline);
    const written = await bridge.file.write({
      workspaceId: ws.workspaceId, relativePath, content: next,
      expectedHash: read.result.revision.hash, newlineStyle: read.result.newlineStyle, hadBom: read.result.hadBom,
    });
    if (!written.ok) {
      toast(written.error.code === "CONFLICT" ? `${name} was changed somewhere else, so nothing was changed here. Try again.`
        : classifySaveFailure(written.error.code) === "readonly" ? `${name} can’t be changed. The file is read-only.` : failed, "error");
      return false;
    }
    workspaceIndex.upsert(ws.workspaceId, relativePath, next, written.result);
    bumpIndex();
    void docsApi.reconcileExternalChange(relativePath);
    return true;
  }, [workspace, toast, bumpIndex, docsApi]);

  /** To another day. A time of day stays as it was. */
  const rescheduleTask = useCallback(async (relativePath: string, line: number, targetDate: string) => {
    const { rewriteScheduledToken } = await import("@takenotes/core/productivity/calendar");
    await rewriteTask(relativePath, line, (current) => rewriteScheduledToken(current, targetDate), "Couldn’t move the task.");
  }, [rewriteTask]);

  /** To an hour of a day, to a day without a time, or off the plan. The due date never changes. */
  const planTask = useCallback(async (relativePath: string, line: number, plan: TaskPlan) => {
    const { rewriteScheduledDay, rewriteScheduledHour, removeScheduledToken } = await import("@takenotes/core/productivity/calendar");
    await rewriteTask(relativePath, line, (current) =>
      plan === null ? removeScheduledToken(current)
        : plan.hour === undefined ? rewriteScheduledDay(current, plan.date) : rewriteScheduledHour(current, plan.date, plan.hour), "Couldn’t plan the task.");
  }, [rewriteTask]);

  const toggleTask = useCallback(async (relativePath: string, line: number) => {
    await rewriteTask(relativePath, line, (current) => current.replace(/\[([ xX])\]/, (_m, mark: string) => (mark === " " ? "[x]" : "[ ]")), "Couldn’t change the task.");
  }, [rewriteTask]);

  return { captureTask, rescheduleTask, planTask, toggleTask };
}
