# 1. How TakeNotes is built today

Read from the code at commit `b372df6`, which is release 0.2.0. A separate audit, `docs/rust-migration/01-today.md` on branch `claude/project-thread-v71mmt`, lists every message, stored file and package. This report keeps to what matters for speed and for choosing a framework.

## The short version

- The notes are plain `.md` files. There is no database and no native add-on, so nothing has to be compiled for Windows.
- Electron is imported in 15 files, all under `apps/desktop/src`. The note rules (`packages/core`, about 11,200 lines) do not know Electron exists.
- The window reaches everything else through one object, `window.takenotes`. That is the seam where a different desktop shell could be fitted.

## The processes

| Process | What it does |
|---|---|
| Main | One copy only, menus, window, all file access, history, drafts, updates, AI connection, WSL |
| Renderer | React 19 screens, the CodeMirror 6 editor, and the whole note index and search |
| GPU, network | Started by Chromium. The app does not ask for them |

The app starts no helper process of its own on a normal folder. WSL folders add one process inside WSL.

## From double-click to writing

1. `main/index.ts` takes the single-copy lock, adds the menu and makes the window. The window shows at once, before there is anything in it.
2. `main/window.ts` loads the page. In the packaged app the first two tries always fail and the third one works. See finding 4 in the [roadmap](07-electron-roadmap.md).
3. React shows the start screen. **The last workspace is not reopened**, so a person always has to click it.
4. `workspace-flows.ts` lists the top folder, then walks the whole tree, then reads every note, one at a time, to build the index.

## The parts that decide speed

| Part | How it works | Where |
|---|---|---|
| Editor | One CodeMirror view, which draws only the lines on screen. Each letter also copies the whole note into a new string for React | `editor/create-editor.ts` |
| Styling | Marks are hidden and chips drawn by our own code over the visible lines | `editor/wysiwyg.ts` |
| Autosave | 1.2 s after the last letter: a history copy, then the write, then an index update | `hooks/use-documents.ts` |
| Write | Compare the SHA-256 of the file, write a temporary file, sync it, rename it over the note | `main/workspace/local-workspace.ts` |
| History | Every save stores the full text again as JSON. Before each one, every stored copy in the workspace is opened and read to find old ones | `main/workspace/recovery.ts` |
| Noticing outside changes | Once a second, the whole folder tree is listed and every file is checked | `main/workspace/native-watch.ts` |
| After any change | The tree is walked again and every note is read again, also when the change was the app's own save | `App.tsx`, `workspace-flows.ts` |
| Search | In memory, in slices of 100 notes so typing is not blocked. Starts 150 ms after the last letter | `core/src/search/hits.ts` |
| Messages | 42 request types and 5 events, as copied plain data | `main/ipc/register.ts`, `preload/index.ts` |

Limits in the code: 10 MiB per note, notes over 1 MiB are left out of search, search reads the first 20,000 characters of a note, and 10,000 files are indexed at most.

## Packaging

`electron-builder` makes an NSIS installer and a ZIP for Windows. The download is 144 MB and unpacks to about 480 MB. Nothing is signed. The Windows package also carries a complete Linux copy of Node for WSL.

## What depends on Electron, and what does not

| Reusable with any web-based shell | Reusable only where JavaScript runs on the file side | Tied to Electron |
|---|---|---|
| React screens, CodeMirror editor, `packages/ui`, `packages/core`, `packages/contracts`, `packages/platform` | `note-service`, `local-workspace`, `drafts`, `recovery`, `native-watch`, WSL code, AI connection, importer. They use Node's `fs`, `crypto`, `child_process` and `net` | Window, menus, dialogs, bin, `takenotes://` links, single copy, page loading, fuses, updater hand-off, installer |

With Qt, WPF, WinUI or Flutter, the first column is lost too, unless the app embeds a browser view. Embedding one brings back most of what the move was meant to remove.

Preferences are kept in Chromium's own `localStorage`. Any other shell would lose them unless the Electron app copied them to a plain file first.
