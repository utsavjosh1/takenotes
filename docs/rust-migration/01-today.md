# How TakeNotes works today

Step 1 of the Rust migration plan: what exists, read from the code. Checked on
2027-01-02 at `main` `b372df6` (version 0.2.0). Nothing here is a decision yet.

**Inferred** marks a conclusion that no file states. Everything else was read in
the file named beside it. Nothing was run on Windows, WSL or macOS.

## In short

- The user's Markdown files are the truth. The app has no database, no native
  Node addon and no plugin system (`docs/architecture.md`).
- Electron itself is used in only 15 files, all under `apps/desktop/src`. The
  note rules live in `packages/core`, which does not import Electron.
- About 15,600 lines are the window (React and CodeMirror). About 7,000 lines
  are the Electron side. `packages/core` is another 11,200.
- `packages/core` is shared. The window, the Electron side, the server, the AI
  connection and the phone code all import it. Moving it to Rust affects all
  of them, not only the desktop app.
- The repository's own rules say a second language needs a written decision
  first (`CONTRIBUTING.md`), and ADR-0003 rejected Rust for the WSL helper. A
  move needs a new ADR that replaces both.

## The parts

| Part | Where | Lines | Role |
|---|---|---|---|
| Window | `apps/desktop/src/renderer` | 15,637 | React 19, CodeMirror 6, search, tasks, graph and canvas screens. No Node access. Builds the note index in memory |
| Electron side | `apps/desktop/src/main` | 6,751 | Files, recovery, WSL, updates, AI connection, menus |
| Bridge | `apps/desktop/src/preload/index.ts` | 281 | One named function per allowed action |
| Shared rules | `packages/core` | 11,204 | Links, search, tasks, calendar, collections, imports, AI tools |
| Design system | `packages/ui` | 2,770 | Tokens, React components, phone styles |
| Platform rules | `packages/platform` | 840 | Paths, shortcuts, what each system can do |
| Messages and errors | `packages/contracts` | 347 | Types, error codes and their plain words |
| Server | `apps/server` | 2,636 | Hono over HTTP: sign-in, notes, AI. Also runs inside WSL |
| Website | `apps/web` | 1,315 | React |
| Phone app | `apps/mobile` | 1,985 | Expo and React Native; unfinished |
| WSL helper | `tools/wsl-helper` | 666 | Older route into WSL, now the fallback |
| AI sidecar | `tools/mcp-sidecar` | 152 | Passes AI requests to the running app |

Lines include comments. Tests are separate: 156 test files and about 1,260 test
cases (counted by pattern), run by Vitest.

## How a save travels

1. The window calls `file:write` with the workspace id, the relative path, the
   text and the SHA-256 of the version it started from.
2. `ipc/register.ts` checks the sender and the values.
3. `services/note-service.ts` picks the route: normal folder, or WSL.
4. `workspace/local-workspace.ts` keeps the path inside the folder, compares the
   hash, writes a temporary file, syncs it and renames it over the note.
5. A changed file gives `CONFLICT`, never a silent overwrite. A change landing
   between the check and the rename is still lost; the code says so.

Byte order marks and line endings are preserved. Limits: 10 MiB per note, 100 MiB
per attachment, 50 MiB per picture.

## Features that any new version must keep

- Writing: page-style editor, tabs, find and replace, spelling, pictures,
  callouts, tables, footnotes, links with suggestions.
- Finding: quick open, command list, search with its own query language, tags,
  collections, favourites, links in both directions, graph, canvas.
- Planning: Today, Tasks, Calendar, daily notes. Every change writes back to the note.
- Safety: drafts after a crash, version history, conflict handling, the system bin.
- Import: Markdown, HTML and TextBundle (`packages/core/src/import`). An Evernote (ENEX)
  reader is in the code but nothing in the app calls it.
- AI: 16 MCP tools (`packages/core/src/mcp/tools.ts`), approval per AI client and workspace, activity log.
- System: WSL folders, `takenotes://` links, custom shortcuts, light and dark, in-app updates on Windows.

## Platforms

| System | Packages (`electron-builder.yml`) | Updates in the app | State in the docs |
|---|---|---|---|
| Windows 11 x64 | NSIS installer, ZIP | Yes | Partly tested; the main target |
| macOS 13+ Intel and Apple silicon | DMG each | No | Not tested |
| Linux x64 | AppImage, deb | No | Partly tested |

Source: `docs/platform/support-matrix.md`, which still lists an RPM that is no
longer built. Nothing is signed. CI tests only on Windows (`.github/workflows/ci.yml`).

## Messages between the window and the app

42 requests, each registered in `apps/desktop/src/main/ipc/register.ts`:

| Group | Channels |
|---|---|
| App | `app:platform`, `app:version`, `app:frameStyle`, `app:setFrameStyle`, `commands:list` |
| Workspace | `workspace:openLocal`, `:create`, `:verifyServer`, `:listRecent`, `:openRecent`, `:close`, `:listWsl`, `:listWslUsers`, and `wsl:connect` |
| Folders | `directory:list`, `:create`, `:rename`, `:delete` |
| Files | `file:read`, `:readPicture`, `:write`, `:create`, `:rename`, `:trash`, `:importBinary`, and `shell:reveal` |
| Drafts | `draft:put`, `:get`, `:clear` |
| History | `recovery:captureChanged`, `:list`, `:read`, `:restore` |
| Daily notes | `daily:getToday`, `:createToday` |
| Import | `import:pick`, `:confirm` |
| AI | `mcp:clients`, `:grant`, `:revoke` |
| Updates | `update:check`, `:download` |

Five events go the other way: `takenotes:wsl-state`, `takenotes:update-progress`,
`takenotes:command`, `takenotes:workspace-change`, `takenotes:uri-action`.

Every reply is `{ ok: true, result }` or `{ ok: false, error }`. The window reaches
all of this through one object, `window.takenotes`. That object is the natural
place to swap what sits behind the window (**inferred**).

## What is stored, and where

| Data | Place | If lost |
|---|---|---|
| Notes, attachments, `.canvas` files | The user's own folders | Real loss |
| Favourites, collections | `.takenotes/` inside the workspace | Real loss, small |
| Recent workspaces | `recent-workspaces.json` | Folders must be picked again |
| Unsaved drafts | `drafts/*.json` | Unsaved words lost |
| Version history, 7 days | `recovery/<key>/<note path>/` | Past versions lost |
| AI approvals and log | `mcp/mcp-grants.json`, `mcp-activity.jsonl` | AI clients must be approved again |
| Window frame, last update check | `frame-style.json`, `update-state.json` | Resets |
| Theme, accent, settings, shortcuts, sidebar, recent notes, servers, detail types | Browser `localStorage`, keys starting `takenotes.` | All preferences reset |
| Server: password hash, sessions, AI keys, workspaces | `$TAKENOTES_DATA/app/` | Sign-in must be set up again |

The JSON files sit in Electron's user data folder, which should be `takenotes`
inside the system's app data folder (**inferred** from the app name and Electron's default).

Two traps for a move:

- **Preferences are inside Chromium's own storage.** A different window engine
  cannot read them. The current app must copy them to a plain file first.
- **Drafts and history are filed under a hash** of workspace type, path, distro
  and Linux user (`workspace/drafts.ts`, `workspace/recovery.ts`). Rust must
  compute the same hash byte for byte, or history seems to vanish.

## What Electron does for the app

| Electron feature | Used for | Where in `apps/desktop/src` |
|---|---|---|
| `BrowserWindow` | One window; hidden title bar on Windows and macOS, system frame on Linux; 800 by 520 minimum | `main/window.ts`, `main/platform/*` |
| `ipcMain`, `ipcRenderer`, `contextBridge` | The messages above | `main/ipc/register.ts`, `preload/index.ts` |
| `Menu` | Menu bar with shortcuts and system roles | `main/platform/menus.ts` |
| `dialog` | Folder and import pickers, startup errors | `main/ipc/register.ts`, `main/import/runner.ts` |
| `shell` | Bin, show in folder, web links, run the installer | `main/ipc/register.ts`, `main/update/updater.ts` |
| `protocol`, `session` | Fallback way to load the window; permission blocking | `main/index.ts`, `main/window.ts` |
| `app` | Single copy running, paths, `takenotes://`, quitting | `main/index.ts`, `main/uri/handler.ts` |
| Chromium | Spelling, editing, clipboard, page rendering | window |
| Fuses | Hardening the packaged program | `tools/scripts/after-pack-fuses.mjs` |

Not used: tray icon, notifications, global shortcuts, auto-start, system keychain,
several windows, `electron-updater`. That keeps the list to replace short.

## What Node does for the app

| Node module | Used for |
|---|---|
| `fs`, `path` | Notes, drafts, history, settings. Changes are found by reading the whole tree every second (`workspace/native-watch.ts`), not by system events |
| `crypto` | SHA-256 versions, random ids, scrypt for the server password |
| `child_process` | `wsl.exe` |
| `net` | Named pipe or Unix socket for the AI sidecar |
| `fetch` | Updates, server check, WSL server |
| `http`, through Hono | The server |

On Windows the app also ships a full Linux copy of Node for WSL
(`build-config.json`, version 24.19.0). The AI sidecar needs Node already
installed on the user's computer (`docs/decisions/ADR-0012-mcp-stdio.md`).

## Packages that ship

| Package | Used for |
|---|---|
| `react`, `react-dom`, `zustand`, `react-hook-form`, `@hookform/resolvers` | The window |
| `@codemirror/*`, `@lezer/highlight` | The editor |
| `yaml` | Note details, favourites, collections. Edits keep comments and layout |
| `valibot` | Checking values |
| `hono`, `@hono/node-server` | The server |
| `expo`, `react-native` and related | The phone app |

There are **no native Node addons** in the desktop app. Open pull requests would
add `@codemirror/language-data` (97), `katex` (98) and `mermaid` (99), all in the
window.

Build tools: Electron 45.2.1, electron-builder, esbuild, Vite, TypeScript, Vitest,
ESLint, Stylelint, Storybook. `CLAUDE.md` still says Electron 44.

## What would be hard to copy exactly in Rust

- **The editor.** `editor/wysiwyg.ts` and its neighbours are built on CodeMirror.
- **Search patterns.** Users can type `/regex/`, and it runs as a JavaScript
  pattern (`core/src/search/query.ts`). Other engines differ.
- **YAML edits** that keep comments and layout (`core/src/index/properties.ts`).
- **Sorting and dates** use the browser's language rules (`localeCompare`, `Intl`).
- **WSL.** Output decoding, user discovery and launch rules are hard-won, and
  their live tests are off in CI.

## Releases and updates

A `vX.Y.Z` tag builds all three systems, then publishes installers, checksums and
a parts list (`.github/workflows/release.yml`). On Windows the app asks GitHub for
the newest release and looks for a file named exactly `takenotes-<version>-win-x64.exe`
plus `SHA256SUMS.txt` (`main/update/version.ts`). **Inferred:** a Rust build
published under that same name would reach today's Windows users through the
updater they already have. That is a useful bridge, and also a risk if published early.

0.2.0 downloads: Windows installer 144 MB, AppImage 126 MB, deb 102 MB, Mac 120 to 125 MB.

## History and open work

- First release 2026-09-16; 241 commits. Commits come from one person, Claude and
  Dependabot, so this looks like a one-person project (**inferred**).
- No open issues. Open pull requests: 91 and 94 to 99. PR 96 to 99 rework the
  editor, so moving it now would collide with them.
- A review on 2027-01-02 found faults that should be fixed before being copied:
  workspace ids change on every open, so AI approvals are lost on restart; any save
  re-reads every note; renaming can miss links; saving can widen file permissions.

## Not known yet

Memory use and startup time have not been measured. Any claim that Rust would
improve them needs a measurement of today's app first.
