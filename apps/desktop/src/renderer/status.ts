import { SAVE_STATES, type SaveState } from "@takenotes/core/save/decisions";
import type { WorkspaceKind } from "@takenotes/platform/types";

/** Words for the status bar and the workspace button. Pure, no React. */
export type DocSaveView = "clean" | "error" | SaveState;
export type ConnectionView = "connected" | "disconnected" | "reconnecting" | "failed";

/** Where a workspace lives, when that is worth saying. A folder on this
 * computer says nothing; a Linux folder names its distribution and user.
 * Both come from the chosen identity, never from the display name. */
export function workspaceOrigin(kind: WorkspaceKind, distro?: string, linuxUser?: string): string {
  if (kind !== "windows-wsl") return "";
  return ["WSL", distro, linuxUser].filter((p) => p && p.length > 0).join(" · ");
}

/** The save state in words. The states and their words come from the shared decision rules. */
export function saveLabel(doc: DocSaveView, savedAt?: string): string {
  if (doc === "clean") return "";
  if (doc === "error") return "Error";
  if (doc === "saved" && savedAt) return `Saved ${savedAt}`;
  return SAVE_STATES[doc].label;
}

/** Said only when something is wrong, and only if the save state is not
 * already saying it. */
export function connectionProblem(connection: ConnectionView, doc: DocSaveView): string {
  if (connection === "connected") return "";
  if (connection === "reconnecting") return "Reconnecting…";
  return doc === "disconnected" ? "" : "Can’t reach this workspace";
}
