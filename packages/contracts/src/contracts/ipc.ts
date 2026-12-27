import type { AppError } from "@takenotes/contracts/errors";
import type { CommandDefinition } from "@takenotes/core/commands/registry";
import type { WorkspaceKind } from "@takenotes/platform/types";

/** Workspace kinds (§11). Legacy `"windows"` means `"windows-local"` and
 *  legacy `"wsl"` means `"windows-wsl"` at the IPC boundary. */
export type WorkspaceType = WorkspaceKind;

export type WorkspaceInfo = {
  workspaceId: string;
  displayName: string;
  type: WorkspaceType;
  connection: "connected" | "disconnected" | "reconnecting" | "failed";
  /** WSL distro (P1-06): explicit identity for the status strip — the
   * renderer never parses it out of display text. */
  distro?: string;
  /** WSL Linux user (P1-03). Never a raw root — main resolves those. */
  linuxUser?: string;
  /** Stable connection key when this workspace rides a Connection record
   * (7b, ADR-0007). Absent for native workspaces; renderer-optional. */
  connectionId?: string;
};

export type RecentWorkspaceInfo = {
  id: string;
  displayName: string;
  type: WorkspaceType;
  /** Folder shown under the name on the welcome screen. */
  path?: string;
};

export type DirectoryEntry = {
  name: string;
  relativePath: string;
  kind: "file" | "directory";
  /** MVP classification for editor decisions. */
  fileClass: "markdown" | "text" | "image" | "other";
  size: number;
  mtimeMs: number;
};

export type FileRevision = {
  hash: string;
  size: number;
  mtimeMs: number;
};

export type FileReadResult = {
  content: string;
  revision: FileRevision;
  newlineStyle: "lf" | "crlf";
  hadBom: boolean;
};

/** A picture's bytes, exactly as they are in the file. */
export type PictureReadResult = {
  bytes: Uint8Array;
  /** Such as `image/png`, from the name of the file. */
  type: string;
};

export type IpcResult<T> = { ok: true; result: T } | { ok: false; error: AppError };

export type WslDistribution = {
  name: string;
  /** Running|Stopped… — absent on the quiet fallback path (names only). */
  state?: string;
  /** WSL version ("2"…); absent on the quiet fallback path. */
  version?: string;
  /** True for the `*` default distro in `wsl -l -v`. */
  isDefault?: boolean;
};

/** Structured Linux-user record (helper `users.list`, `/etc/passwd`-backed).
 * The renderer receives these only — it never parses passwd itself and
 * never gains shell execution. */
export type WslLinuxUser = {
  username: string;
  uid: number;
  gid?: number;
  home: string;
  shell?: string;
  /** True for the user the discovery helper ran as (distro default user).
   * The picker offers it as the preselected "Default" row. */
  isDefault?: boolean;
};

export type UpdateCheckResult = {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string | null;
  releaseNotes: string | null;
};

export type UpdateProgress = {
  phase: "downloading" | "verifying" | "launching";
  receivedBytes: number;
  totalBytes: number | null;
};

export type SearchMatch = {
  relativePath: string;
  line: number;
  column: number;
  preview: string;
};

export type RecoverySnapshotMeta = {
  snapshotId: string;
  workspaceId: string;
  relativePath: string;
  createdAt: number;
  contentHash: string;
  byteLength: number;
  reason: "edit" | "save" | "close" | "shutdown" | "restore-before" | "before-overwrite" | "before-reload" | "before-agent-undo";
};

export type RecoverySnapshotRead = RecoverySnapshotMeta & {
  content: string;
};

export type RecoveryRestoreResult = {
  revision: FileRevision;
  content: string;
  preRestoreSnapshot: RecoverySnapshotMeta | null;
};

export type DailyNoteInfo = {
  date: string;
  relativePath: string;
  exists: boolean;
};

export type DailyNoteCreateResult = DailyNoteInfo & {
  exists: true;
  revision: FileRevision;
  content: string;
};

export type CommandListResult = CommandDefinition[];

export type WorkspaceChangeEvent = {
  workspaceId: string;
  /** Null means "somewhere in the workspace changed; refresh tree/index". */
  relativePath: string | null;
  kind: "changed" | "renamed" | "deleted";
};

export type PlatformReport = {
  platform: "windows" | "macos" | "linux";
  arch: string;
  capabilities: {
    wsl: boolean;
    updates: boolean;
    macTrafficLights: boolean;
    supportsWayland: boolean;
  };
  workspaceKind: WorkspaceType;
  wayland: boolean;
  shortcuts: Record<string, string>;
};
