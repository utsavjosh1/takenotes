# Security

## Baseline

- Renderer: `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`.
- Preload exposes one named function per operation; no `ipcRenderer`, `fs`,
  `shell`, `child_process`, or `require` reaches React.
- Every privileged IPC handler validates sender, arguments, workspace id,
  relative path, then operates and returns a structured `{ ok, result|error }`.
  The sender rule is uniform — including low-sensitivity handlers like
  `app:platform` and `app:version` — enforced by the shared
  `src/main/ipc/guard.ts` boundary and tripwired by `tests/ipc/sender-guard.test.ts`.
- Recovery snapshots are namespaced by stable workspace identity and scoped
  reads never cross workspaces (`NOT_FOUND`, never another workspace's bytes).

## Path confinement

- Renderer paths are workspace-relative only. Absolute paths, NUL bytes, `..`
  traversal, and illegal components are rejected.
- Windows workspaces use `path.win32` semantics; WSL workspaces use
  `path.posix`. Never mixed.
- MVP symlink policy: do not traverse symlinked directories; reject operations
  through symlink paths (`lstat` walk + realpath containment check).
  Windows reparse/junction escapes are rejected where detectable.

## Honest limitation (MVP)

This implementation uses ordinary Node filesystem APIs, not handle-relative
native filesystem code. It protects against accidental renderer escape,
malformed relative paths, and symlink/reparse traversal, with real-path
validation — but it does NOT claim resistance to every concurrent filesystem
race caused by a malicious local process. If the product ever executes
untrusted plugins, remote code, or adversarial content, revisit confinement
(see ADR-0004) before shipping that.

## Content

- Pictures in a note: the window has no file access. It asks for one through
  `file:readPicture`, which takes a workspace-relative path, follows the path
  rules above, opens only picture types up to 50 MB and never writes. The bytes
  are shown from memory (`img-src blob:`) in an `<img>`, where an SVG runs no
  script and loads nothing. Addresses on the web, `file:` addresses and paths
  outside the workspace are never requested.
- Markdown preview (when built) disables raw HTML, sanitizes URLs, blocks
  remote images by default. No `javascript:`/`file:`/`data:` from note content.
- External links: allow `https:`, `mailto:` only, via `shell.openExternal`
  after explicit user action. Navigation and new windows are otherwise blocked.
- Drafts/settings live under `app.getPath("userData")`, never inside notes.
- Helper stdout carries only protocol frames; diagnostics go to stderr.
- Application shutdown never runs `wsl --shutdown`.
