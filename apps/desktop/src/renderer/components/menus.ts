import type { CommandId } from "@takenotes/core/commands/registry";
import type { DirectoryEntry, WorkspaceInfo } from "@takenotes/contracts/ipc";
import { isWslKind, moveToTrashLabel, revealLabel } from "@takenotes/platform/filesystem";
import type { DesktopPlatform } from "@takenotes/platform";
import { isCanvasPath } from "@takenotes/core/canvas/model";
import type { CtxMenu } from "./types";
import { getBridge } from "../bridge";
import type { PlatformState } from "../hooks/use-platform";
import type { PaneLayout } from "../panes";
import { paneDocs } from "../panes";

export type MenuOps = {
  openFile: (rel: string) => void;
  beginRename: (rel: string) => void;
  removeEntry: (entry: DirectoryEntry) => void;
  trashEntry: (entry: DirectoryEntry) => void;
  beginCreate: (dir: string, folder: boolean) => void;
  select: (rel: string) => void;
  closeTab: (key: string) => void;
  closeTabSilent: (key: string) => void;
  togglePinnedTab: (key: string) => void;
  executeCommand: (id: CommandId) => void;
  refreshAll: () => void;
  openLocal: () => void;
  copyPath: (rel: string) => void;
  addFavorite: (entry: DirectoryEntry) => void;
  /** Opens the dialog that asks which folder. */
  moveToFolder: (rels: string[]) => void;
};

/** What deleting a note or a folder does here, in the words of this system. */
export const deleteLabel = (kind: WorkspaceInfo["type"], platform: DesktopPlatform): string =>
  (isWslKind(kind) ? "Delete for good…" : moveToTrashLabel(platform));

/** File/folder context menu. Pure factory: positioning stays with the
 * caller, items are built from the entry + platform + domain ops. */
export function buildFileMenu(
  e: React.MouseEvent,
  entry: DirectoryEntry,
  ctx: { chosen: string[]; workspaceId: string; workspaceType: WorkspaceInfo["type"]; platform: PlatformState; shortcut: (id: CommandId) => string; ops: MenuOps },
): NonNullable<CtxMenu> {
  const { platform, shortcut, ops } = ctx;
  const openable = entry.kind !== "directory" && (entry.fileClass === "markdown" || entry.fileClass === "text" || isCanvasPath(entry.relativePath));
  const move = { label: ctx.chosen.length > 1 ? `Move ${ctx.chosen.length} items to folder…` : "Move to folder…", run: () => ops.moveToFolder(ctx.chosen) };
  ops.select(entry.relativePath);
  return {
    x: e.clientX, y: e.clientY,
    items: entry.kind === "directory" ? [
      { label: "New note here", run: () => ops.beginCreate(entry.relativePath, false) },
      { label: "New folder…", run: () => ops.beginCreate(entry.relativePath, true) },
      { label: "---", run: () => undefined },
      { label: "Rename", shortcut: shortcut("tree.rename"), run: () => ops.beginRename(entry.relativePath) },
      move,
      { label: "Copy path", run: () => ops.copyPath(entry.relativePath) },
      { label: "Add to Favourites", run: () => ops.addFavorite(entry) },
      { label: revealLabel(platform.platform), run: () => void getBridge()?.shell.reveal(ctx.workspaceId, entry.relativePath) },
      { label: "---", run: () => undefined },
      { label: deleteLabel(ctx.workspaceType, platform.platform), shortcut: shortcut("tree.trash"), danger: true, run: () => void ops.removeEntry(entry) },
    ] : [
      ...(openable ? [{ label: "Open", run: () => ops.openFile(entry.relativePath) }] : []),
      { label: "Rename", shortcut: shortcut("tree.rename"), run: () => ops.beginRename(entry.relativePath) },
      move,
      { label: "Copy path", run: () => ops.copyPath(entry.relativePath) },
      { label: "Add to Favourites", run: () => ops.addFavorite(entry) },
      { label: revealLabel(platform.platform), run: () => void getBridge()?.shell.reveal(ctx.workspaceId, entry.relativePath) },
      { label: "---", run: () => undefined },
      { label: deleteLabel(ctx.workspaceType, platform.platform), shortcut: shortcut("tree.trash"), danger: true, run: () => void ops.trashEntry(entry) },
    ],
  };
}

export function buildTabMenu(
  e: React.MouseEvent,
  key: string,
  layout: PaneLayout,
  ctx: { shortcut: (id: CommandId) => string; ops: MenuOps },
): NonNullable<CtxMenu> {
  const doc = layout.docs[key];
  return {
    x: e.clientX, y: e.clientY,
    items: [
      { label: doc?.pinned ? "Unpin tab" : "Pin tab", run: () => ctx.ops.togglePinnedTab(key) },
      { label: "Close", shortcut: ctx.shortcut("note.close"), run: () => ctx.ops.closeTab(key) },
      {
        label: "Close others",
        run: () => {
          // Bulk close stays silent: prompting per tab would be hostile.
          for (const k of paneDocs(layout).map((d) => d.key).filter((k) => k !== key)) ctx.ops.closeTabSilent(k);
        },
      },
      {
        label: "Close to the right",
        run: () => {
          const keys = paneDocs(layout).map((d) => d.key);
          // Bulk close stays silent: prompting per tab would be hostile.
          for (const k of keys.slice(keys.indexOf(key) + 1)) ctx.ops.closeTabSilent(k);
        },
      },
    ],
  };
}

export function buildSidebarMenu(
  e: React.MouseEvent,
  ctx: { shortcut: (id: CommandId) => string; ops: MenuOps },
): NonNullable<CtxMenu> {
  return {
    x: e.clientX, y: e.clientY,
    items: [
      { label: "New note", shortcut: ctx.shortcut("note.new"), run: () => ctx.ops.executeCommand("note.new") },
      { label: "New folder…", run: () => ctx.ops.beginCreate("", true) },
      { label: "---", run: () => undefined },
      { label: "Open all folders", run: () => ctx.ops.executeCommand("tree.expandAll") },
      { label: "Close all folders", run: () => ctx.ops.executeCommand("tree.collapseAll") },
      { label: "Read files again", run: () => ctx.ops.refreshAll() },
      { label: "Open another folder…", run: () => ctx.ops.openLocal() },
    ],
  };
}
