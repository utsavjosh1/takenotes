import { contextBridge, ipcRenderer } from "electron";
import type {
  CommandListResult,
  DailyNoteCreateResult,
  DailyNoteInfo,
  DirectoryEntry,
  FileReadResult,
  FileRevision,
  IpcResult,
  PictureReadResult,
  PlatformReport,
  RecentWorkspaceInfo,
  RecoveryRestoreResult,
  RecoverySnapshotMeta,
  RecoverySnapshotRead,
  UpdateCheckResult,
  UpdateProgress,
  WorkspaceChangeEvent,
  WorkspaceInfo,
  WslDistribution,
  WslLinuxUser,
} from "@takenotes/contracts/ipc";
import type { CommandId } from "@takenotes/core/commands/registry";

/** Narrow typed preload bridge. No generic channel invocation is exposed. */
export type TakeNotesApi = {
  draft: {
    /** Persist a crash-recovery draft (debounced by the caller; recovery only, never `Saved`). */
    put(args: { workspaceId: string; relativePath: string; baseRevisionHash: string; content: string }): Promise<IpcResult<null>>;
    get(workspaceId: string, relativePath: string): Promise<IpcResult<DraftSummary | null>>;
    clear(workspaceId: string, relativePath: string): Promise<IpcResult<null>>;
  };
  recovery: {
    captureChanged(args: {
      workspaceId: string;
      relativePath: string;
      content: string;
      reason: "edit" | "save" | "close" | "shutdown" | "restore-before" | "before-overwrite" | "before-reload" | "before-agent-undo";
    }): Promise<IpcResult<RecoverySnapshotMeta | null>>;
    list(workspaceId: string, relativePath: string): Promise<IpcResult<RecoverySnapshotMeta[]>>;
    read(workspaceId: string, snapshotId: string): Promise<IpcResult<RecoverySnapshotRead>>;
    restore(args: {
      workspaceId: string;
      relativePath: string;
      snapshotId: string;
      currentContent: string;
      expectedHash: string;
      newlineStyle: "lf" | "crlf";
      hadBom: boolean;
    }): Promise<IpcResult<RecoveryRestoreResult>>;
  };
  daily: {
    getToday(workspaceId: string): Promise<IpcResult<DailyNoteInfo>>;
    createToday(workspaceId: string): Promise<IpcResult<DailyNoteCreateResult>>;
  };
  workspace: {
    openLocal(): Promise<IpcResult<WorkspaceInfo | null>>;
    /** Creates `<Documents>/<name>` with a welcome note and opens it. */
    create(name: string): Promise<IpcResult<WorkspaceInfo>>;
    /** Checks an access token against a takenotes server; opens its browser editor on success. */
    verifyServer(address: string, token: string): Promise<IpcResult<{ locked?: boolean }>>;
    listRecent(): Promise<IpcResult<RecentWorkspaceInfo[]>>;
    openRecent(id: string): Promise<IpcResult<WorkspaceInfo>>;
    close(workspaceId: string): Promise<IpcResult<null>>;
    listWslDistributions(): Promise<IpcResult<WslDistribution[]>>;
    /** Interactive Linux users for one selected distro (`/etc/passwd`-backed).
     * Structured records only — no shell execution reaches the renderer. */
    listWslUsers(distro: string): Promise<IpcResult<WslLinuxUser[]>>;
    connectWsl(distro: string, linuxUser: string, linuxPath: string): Promise<IpcResult<WorkspaceInfo>>;
  };
  directory: {
    list(workspaceId: string, relativePath: string): Promise<IpcResult<DirectoryEntry[]>>;
    create(workspaceId: string, relativePath: string): Promise<IpcResult<null>>;
    rename(workspaceId: string, oldPath: string, newPath: string, opts?: { autoUpdateLinks?: boolean }): Promise<IpcResult<null>>;
    delete(workspaceId: string, relativePath: string, recursive?: boolean): Promise<IpcResult<null>>;
  };
  file: {
    read(workspaceId: string, relativePath: string): Promise<IpcResult<FileReadResult>>;
    /** A picture's bytes, so that a note can show it. Picture files inside the workspace only. */
    readPicture(workspaceId: string, relativePath: string): Promise<IpcResult<PictureReadResult>>;
    rename(workspaceId: string, oldPath: string, newPath: string, opts?: { autoUpdateLinks?: boolean }): Promise<IpcResult<null>>;
    trash(workspaceId: string, relativePath: string): Promise<IpcResult<null>>;
    write(args: {
      workspaceId: string;
      relativePath: string;
      content: string;
      expectedHash: string;
      newlineStyle: "lf" | "crlf";
      hadBom: boolean;
    }): Promise<IpcResult<FileRevision>>;
    /** Never overwrites. With `content` the note is made with its text; if that fails, no file is left behind. */
    create(workspaceId: string, relativePath: string, content?: string): Promise<IpcResult<FileRevision>>;
    /** Raw-byte attachment import (base64 over IPC; Step 4). */
    importBinary(args: {
      workspaceId: string;
      relativePath: string;
      base64: string;
    }): Promise<IpcResult<FileRevision>>;
  };
  shell: {
    reveal(workspaceId: string, relativePath: string): Promise<IpcResult<null>>;
  };
  import: {
    pick(
      workspaceId: string,
      options: { mode: "files" | "folder"; attachmentLocation: string; attachmentFolder: string },
    ): Promise<IpcResult<ImportPreview>>;
    confirm(workspaceId: string, token: string): Promise<IpcResult<ImportSummary>>;
  };
  mcp: {
    clients(): Promise<IpcResult<McpClientsSummary>>;
    grant(clientId: string, workspaceId: string): Promise<IpcResult<null>>;
    revoke(clientId: string, workspaceId?: string): Promise<IpcResult<null>>;
  };
  commands: {
    list(): Promise<IpcResult<CommandListResult>>;
  };
  app: {
    version(): Promise<IpcResult<string>>;
    platform(): Promise<IpcResult<PlatformReport>>;
    /** Stored window-frame preference (`auto` when never set). */
    frameStyle(): Promise<IpcResult<"auto" | "native">>;
    /** Persist the frame preference; applies after restart. */
    setFrameStyle(style: "auto" | "native"): Promise<IpcResult<"auto" | "native">>;
  };
  update: {
    /** Check for a newer stable release. `manual=true` always runs (shows
     *  errors); `false` is the silent startup path (cadence-gated). */
    check(manual: boolean): Promise<IpcResult<UpdateCheckResult>>;
    /** Download, checksum-verify, launch installer, quit. */
    download(): Promise<IpcResult<null>>;
  };
  events: {
    onWslState(callback: (state: string) => void): () => void;
    onUpdateProgress(callback: (progress: UpdateProgress) => void): () => void;
    onCommand(callback: (id: CommandId) => void): () => void;
    onWorkspaceChange(callback: (event: WorkspaceChangeEvent) => void): () => void;
    onUriAction(callback: (delivery: { ok: boolean; raw: string; payload: unknown }) => void): () => void;
  };
};

/** Approval-screen model for Settings → Automation (Step 8). Renderer-safe:
 * ids + display names only, never roots. */
export type McpClientsSummary = {
  granted: { clientId: string; grants: { workspaceId: string; displayName: string | null; grantedAt: number }[] }[];
  /** Denied clients with no grants yet — the approval queue. */
  pending: string[];
  workspaces: { id: string; displayName: string }[];
  activity: { seq: number; at: number; clientId: string; tool: string; workspaceId?: string; ok: boolean; errorCode?: string }[];
  /** Exact `node "…"` command agents run. */
  sidecarCommand: string;
};

/** Import preview/summary for the confirm screen (Step 8). No outside
 * absolute paths and no bytes cross to the renderer. */
export type ImportPreview = {
  token: string;
  notes: { targetPath: string; sourceRel: string; chars: number }[];
  attachments: { targetPath: string; sourceRel: string; bytes: number }[];
  unmapped: { note: string; ref: string }[];
  warnings: string[];
  skipped: { rel: string; reason: string }[];
};

export type ImportSummary = {
  notes: number;
  attachments: number;
  errors: { target: string; message: string }[];
};

export type DraftSummary = {
  content: string;
  baseRevisionHash: string;
  updatedAt: number;
  stale: boolean;
};

const api: TakeNotesApi = {
  daily: {
    getToday: (workspaceId) => ipcRenderer.invoke("daily:getToday", workspaceId),
    createToday: (workspaceId) => ipcRenderer.invoke("daily:createToday", workspaceId),
  },
  draft: {
    put: (args) => ipcRenderer.invoke("draft:put", args),
    get: (workspaceId, relativePath) => ipcRenderer.invoke("draft:get", workspaceId, relativePath),
    clear: (workspaceId, relativePath) => ipcRenderer.invoke("draft:clear", workspaceId, relativePath),
  },
  recovery: {
    captureChanged: (args) => ipcRenderer.invoke("recovery:captureChanged", args),
    list: (workspaceId, relativePath) => ipcRenderer.invoke("recovery:list", workspaceId, relativePath),
    read: (workspaceId, snapshotId) => ipcRenderer.invoke("recovery:read", workspaceId, snapshotId),
    restore: (args) => ipcRenderer.invoke("recovery:restore", args),
  },
  workspace: {
    openLocal: () => ipcRenderer.invoke("workspace:openLocal"),
    create: (name) => ipcRenderer.invoke("workspace:create", name),
    verifyServer: (address, token) => ipcRenderer.invoke("workspace:verifyServer", address, token),
    listRecent: () => ipcRenderer.invoke("workspace:listRecent"),
    openRecent: (id) => ipcRenderer.invoke("workspace:openRecent", id),
    close: (workspaceId) => ipcRenderer.invoke("workspace:close", workspaceId),
    listWslDistributions: () => ipcRenderer.invoke("workspace:listWsl"),
    listWslUsers: (distro) => ipcRenderer.invoke("workspace:listWslUsers", distro),
    connectWsl: (distro, linuxUser, linuxPath) => ipcRenderer.invoke("wsl:connect", distro, linuxUser, linuxPath),
  },
  directory: {
    list: (workspaceId, relativePath) => ipcRenderer.invoke("directory:list", workspaceId, relativePath),
    create: (workspaceId, relativePath) => ipcRenderer.invoke("directory:create", workspaceId, relativePath),
    rename: (workspaceId, oldPath, newPath, opts) => ipcRenderer.invoke("directory:rename", workspaceId, oldPath, newPath, opts),
    delete: (workspaceId, relativePath, recursive) =>
      ipcRenderer.invoke("directory:delete", workspaceId, relativePath, recursive),
  },
  file: {
    read: (workspaceId, relativePath) => ipcRenderer.invoke("file:read", workspaceId, relativePath),
    readPicture: (workspaceId, relativePath) => ipcRenderer.invoke("file:readPicture", workspaceId, relativePath),
    rename: (workspaceId, oldPath, newPath, opts) => ipcRenderer.invoke("file:rename", workspaceId, oldPath, newPath, opts),
    trash: (workspaceId, relativePath) => ipcRenderer.invoke("file:trash", workspaceId, relativePath),
    write: (args) => ipcRenderer.invoke("file:write", args),
    create: (workspaceId, relativePath, content) => ipcRenderer.invoke("file:create", workspaceId, relativePath, content),
    importBinary: (args) => ipcRenderer.invoke("file:importBinary", args),
  },
  shell: {
    reveal: (workspaceId, relativePath) => ipcRenderer.invoke("shell:reveal", workspaceId, relativePath),
  },
  import: {
    pick: (workspaceId, options) => ipcRenderer.invoke("import:pick", workspaceId, options),
    confirm: (workspaceId, token) => ipcRenderer.invoke("import:confirm", workspaceId, token),
  },
  mcp: {
    clients: () => ipcRenderer.invoke("mcp:clients"),
    grant: (clientId, workspaceId) => ipcRenderer.invoke("mcp:grant", clientId, workspaceId),
    revoke: (clientId, workspaceId) => ipcRenderer.invoke("mcp:revoke", clientId, workspaceId),
  },
  commands: {
    list: () => ipcRenderer.invoke("commands:list"),
  },
  app: {
    version: () => ipcRenderer.invoke("app:version"),
    platform: () => ipcRenderer.invoke("app:platform"),
    frameStyle: () => ipcRenderer.invoke("app:frameStyle"),
    setFrameStyle: (style) => ipcRenderer.invoke("app:setFrameStyle", style),
  },
  update: {
    check: (manual) => ipcRenderer.invoke("update:check", manual),
    download: () => ipcRenderer.invoke("update:download"),
  },
  events: {
    onWslState: (callback) => {
      const listener = (_event: unknown, state: string) => callback(state);
      ipcRenderer.on("takenotes:wsl-state", listener as (...args: unknown[]) => void);
      return () => ipcRenderer.removeListener("takenotes:wsl-state", listener as (...args: unknown[]) => void);
    },
    onUpdateProgress: (callback) => {
      const listener = (_event: unknown, progress: UpdateProgress) => callback(progress);
      ipcRenderer.on("takenotes:update-progress", listener as (...args: unknown[]) => void);
      return () => ipcRenderer.removeListener("takenotes:update-progress", listener as (...args: unknown[]) => void);
    },
    onCommand: (callback) => {
      const listener = (_event: unknown, id: CommandId) => callback(id);
      ipcRenderer.on("takenotes:command", listener as (...args: unknown[]) => void);
      return () => ipcRenderer.removeListener("takenotes:command", listener as (...args: unknown[]) => void);
    },
    onWorkspaceChange: (callback) => {
      const listener = (_event: unknown, payload: WorkspaceChangeEvent) => callback(payload);
      ipcRenderer.on("takenotes:workspace-change", listener as (...args: unknown[]) => void);
      return () => ipcRenderer.removeListener("takenotes:workspace-change", listener as (...args: unknown[]) => void);
    },
    onUriAction: (callback) => {
      const listener = (_event: unknown, delivery: { ok: boolean; raw: string; payload: unknown }) => callback(delivery);
      ipcRenderer.on("takenotes:uri-action", listener as (...args: unknown[]) => void);
      return () => ipcRenderer.removeListener("takenotes:uri-action", listener as (...args: unknown[]) => void);
    },
  },
};

contextBridge.exposeInMainWorld("takenotes", api);

declare global {
  interface Window {
    takenotes: TakeNotesApi;
  }
}
