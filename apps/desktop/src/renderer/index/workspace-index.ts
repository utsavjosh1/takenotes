import type { AppError } from "@takenotes/contracts/errors";
import type { DirectoryEntry, FileReadResult, IpcResult, WorkspaceInfo } from "@takenotes/contracts/ipc";
import { MAX_INDEX_FILE_BYTES, WorkspaceIndex, type IndexInput } from "@takenotes/core/index/store";
import { isCanvasPath } from "@takenotes/core/canvas/model";
import type { FileRevision } from "@takenotes/contracts/ipc";

/** Renderer-side workspace index wiring (P1-07).
 *
 * The index lives in the renderer, fed through the established file
 * boundary (`directory.list` + `file.read` — the same ops every host
 * serves, so `windows-local` and `windows-wsl` parse identically). No new
 * IPC, no preload change, no main change: mutations already flow through
 * App, which upserts/removes exactly the affected file after each
 * successful mutation (P1-01 hook). No watcher in P1 — refresh happens on
 * workspace open, manual Refresh/Reconnect, and after mutations. Files
 * changed outside the app while open (another editor, sync) appear in the
 * index at the next refresh/rebuild; tree-expand needs no hook because the
 * open-build is eager and covers unexpanded directories.
 *
 * Error isolation: one unreadable file never kills the build (counted as
 * skipped), but a workspace-level failure (DISCONNECTED, root list
 * failure) aborts honestly instead of presenting a partial index as
 * complete. Parse errors are impossible by construction (the parser is
 * total); bad YAML degrades to `{}` inside the entry.
 */

/** One shared store; entries are namespaced per `workspaceId` inside. */
export const workspaceIndex = new WorkspaceIndex();

/** Post-write index sync: notes parse into the index, `.canvas` files
 * never do (JSON would pollute search/backlinks) — a stale canvas entry
 * drops instead. Callers use this instead of raw `upsert` after any
 * mutation so canvas files cannot leak into the index. */
export function syncFileIndex(
  store: WorkspaceIndex,
  workspaceId: string,
  relativePath: string,
  content: string,
  revision: FileRevision,
): void {
  if (isCanvasPath(relativePath)) store.remove(workspaceId, relativePath);
  else store.upsert(workspaceId, relativePath, content, revision);
}

/** Structural slice of the preload API the build consumes (injectable for tests). */
export type IndexApi = {
  directory: {
    list(workspaceId: string, relativePath: string): Promise<IpcResult<DirectoryEntry[]>>;
  };
  file: {
    read(workspaceId: string, relativePath: string): Promise<IpcResult<FileReadResult>>;
  };
};

export type IndexBuildResult =
  | { ok: true; indexed: number; skipped: number; truncated: boolean }
  | { ok: false; error: AppError };

/** Non-note directories never enter the index (mirrors the old filesystem
 * scan's exclusion list, so Search keeps its existing coverage). */
const EXCLUDED_DIRS = new Set([".git", "node_modules", "dist", "build", "coverage", ".next", ".cache"]);

/** Safety bound on bulk builds. Hitting it reports `truncated: true` — the
 * index never silently omits eligible files (P1-08 precondition). */
export const MAX_LISTED_FILES = 10_000;

export type IndexBuildSummary = { indexed: number; skipped: number; truncated: boolean };

/**
 * User-visible completeness notice for an index build (H-04).
 *
 * Pure function (no React) so the visibility rule itself is unit-tested:
 * - complete index → `null` (no warning)
 * - file-count cap hit → partial-index warning (listing truncated)
 * - oversized/unreadable files skipped → incomplete-search indication
 *
 * The two bounds are reported distinctly: a truncated LISTING (cap) is not
 * the same as a skipped FILE (>1 MiB), and the message says which.
 */
export function indexStatusMessage(summary: IndexBuildSummary): string | null {
  if (summary.truncated && summary.skipped > 0) {
    return `Partial index · ${summary.indexed} files (over ${MAX_LISTED_FILES} files, ${summary.skipped} skipped) — Search may be incomplete`;
  }
  if (summary.truncated) {
    return `Partial index · ${summary.indexed} files (over ${MAX_LISTED_FILES} files) — Search may be incomplete`;
  }
  if (summary.skipped > 0) {
    return `Search may be incomplete · ${summary.skipped} file${summary.skipped === 1 ? "" : "s"} skipped (too large or unreadable)`;
  }
  return null;
}

/** Full (re)build from filesystem bytes. Returns counts; workspace-level
 * failures come back as `{ ok: false }` for the caller to surface. */
export async function buildWorkspaceIndex(
  api: IndexApi,
  store: WorkspaceIndex,
  workspace: WorkspaceInfo,
): Promise<IndexBuildResult> {
  const wid = workspace.workspaceId;
  const out: DirectoryEntry[] = [];
  const queue = [""];
  let truncated = false;
  for (let i = 0; i < queue.length; i++) {
    const res = await api.directory.list(wid, queue[i]!);
    if (!res.ok) return { ok: false, error: res.error };
    for (const e of res.result) {
      if (e.kind === "directory") {
        if (!EXCLUDED_DIRS.has(e.name)) queue.push(e.relativePath);
      } else if (e.fileClass === "markdown" || e.fileClass === "text") {
        if (out.length >= MAX_LISTED_FILES) truncated = true;
        else out.push(e);
      }
    }
  }

  // Collect-then-rebuild: the swap is atomic per workspace, so files
  // deleted outside the app drop instead of lingering as stale entries.
  const inputs: IndexInput[] = [];
  let skipped = 0;
  for (const e of out) {
    // >1 MiB skipped without reading (size is known from the listing).
    if (e.size > MAX_INDEX_FILE_BYTES) {
      skipped += 1;
      continue;
    }
    const read = await api.file.read(wid, e.relativePath);
    if (!read.ok) {
      // The file vanished mid-build (NOT_FOUND) or is unreadable: skip it,
      // but a dead connection aborts — a partial index must never pose as
      // complete when the workspace itself is unavailable.
      if (read.error.code === "DISCONNECTED") return { ok: false, error: read.error };
      skipped += 1;
      continue;
    }
    if (read.result.content.length > MAX_INDEX_FILE_BYTES) {
      skipped += 1;
      continue;
    }
    inputs.push({ workspaceId: wid, relativePath: e.relativePath, content: read.result.content, revision: read.result.revision });
  }
  store.rebuild(wid, inputs);
  // Warm the typed edge table once per rebuild (backlinks/graph/Collections
  // consume it later via `store.edges`; no UI reads it yet).
  store.edges(wid);
  return { ok: true, indexed: inputs.length, skipped, truncated };
}
