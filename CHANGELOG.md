# Changelog

All notable changes to takenotes.

## [Unreleased]

### Added

- Code has colours, for about 150 languages. Name the language on the first
  fence line, as in ```` ```python ````.
- Formulas are drawn: `$x$` in a sentence, `$$` on lines of its own, and the
  `\(x\)` and `\[x\]` that AI chats write. Put the caret in one to change its text,
  with the drawing under it as you type.
- Diagrams written in Mermaid are drawn, in the app's colours, light and dark.
  Click one to change its text. One with a mistake is shown as written, and says
  which line to look at.

### Changed

- Tables are a real grid, with columns that line up. Wide ones move sideways on
  their own. Write in a cell as anywhere else: Tab and Enter go to the next cell
  and the one below, and add a row at the end. An edit in one cell can't break
  the row.
- Code is one box with its language as a small label. The fence marks show only
  while the caret is on their line, and wrapped lines keep their indent.
- Lists of numbered sources and footnotes stand beside their numbers. Ctrl+click
  on `[12]` or a footnote number goes to where it is explained. Long addresses
  show their start and end, and in full while the caret is in them.
- Quotes and coloured notes are one block from the first line to the last, and
  warnings, tips and dangers have their own colour.
- Wrapped lines in lists start under the first word.

### Fixed

- `[12]` and other words in brackets that lead nowhere no longer look like links.
- HTML in a note (`<br>`, `<b>`, `<kbd>`, `<details>`, centred blocks), signs such
  as `&amp;`, `\*`, `==highlight==`, underlined headings and `$maths$` read as
  they are meant to instead of as code.
- "On this page" shows headings without their marks.

## [0.2.0] - 2027-01-02

### Added

- "Move to folder…" in a note's menu and in the menu of the file list, for a
  note, a folder or everything chosen. Type to find the folder. It says when a
  name is taken there or a link would stop working, and offers Undo.
- A collection gets its name and its search in one dialog, which counts the
  notes that match. Both can be changed later. Before, the search had to be
  written into a file by hand. Comments and anything else in that file stay.
- Pictures show inside notes, with their name or your words as the caption.
  Only pictures in the workspace are shown: nothing is loaded from the web, and
  Linux folders can't show them yet. If one is missing or can't be opened, the
  note says why in its place.

### Changed

- The icon strip is in three groups: Files, Search, Favourites; Today, Tasks,
  Calendar; Tags, Collections, Graph. Recent notes moved under Favourites, and
  the shortcuts list opens with Ctrl+/, from the command list or in Settings.
- The title bar shows a badge only for a Linux folder. The status bar shows the
  save state, anything that is wrong, History and the word count.
- Under 1200 px the side panel slides over the note, and under 900 px the
  sidebar does too. The side panel button works at every width.
- Only one place looks selected: a page or Settings no longer leaves a note tab
  or another icon marked as open.
- The file list always shows the open note: its folder opens and its row scrolls
  into view. Letters, Home and End move through the list, and a new folder is
  named where it will be.
- Search shows notes named like the search first, then the latest. Lines read as
  plain words, three for each note, and the options are behind Filters.
- Favourites are one line each, with saved searches and recent notes in their
  own sections. Removing one offers Undo.
- The sidebar edge can be moved with the arrow keys.
- Notices about a note sit under it, so the text no longer jumps while writing.
- A long note name wraps instead of being cut off, and the text starts in line
  with it. The word count is only in the status bar. Tags under the name open
  their notes.
- The side panel is called "About this note". Links are one line each, details
  read as text until they are chosen, and the part being read is marked.
- The find bar is under the tabs, above the page.
- "Edit as plain text" shows the file in one plain typeface, with the way back.
- Focus mode says how to leave it. Asking for a panel or Search there ends it.
- F2 while writing renames the open note.
- Today is one list: overdue, planned and due today. "Plan the day" puts the
  hours beside it. Each task shows once, events are included, and a ticked task
  stays in place until the page is left.
- Tasks are one line each, the nearest day first.
- The calendar has hours. Dropping a task on an hour plans it for that hour, on
  "Any time" for that day, and in a month the time stays.
- Tags, Collections and Details show names on the left and their notes on the
  right. Renaming a detail has its own button.
- The graph fills the page and keeps linked notes together. Arrow keys move
  between notes, and names never cover each other.
- A canvas fills the page. Its tools are at the foot, and those for a card are
  beside the card. Removing a card offers Undo, and notes and pictures are
  picked from a list. Its file is written as before.
- The file list is sorted by name or by last change. "Created" is gone, because
  it sorted by last change too.
- Find a note and the command list forgive small typos and take words in any
  order. With no match, Enter looks inside the notes. Creating the note is the
  line below, or Shift+Enter, so a typing mistake never makes a file.
  Commands that can't run now are left out until their name is typed, and then
  say why.
- Commands, menus and dialogs use the same plain words everywhere. The app menu
  says takenotes.
- Questions are asked in the app's own dialogs, and the button says what will
  happen. Every dialog closes by its button, by a click outside and by Esc.
- Short messages stand at the foot of the page, one at a time. Undo stays for
  ten seconds and waits while it is pointed at.
- "Add to your notes" starts on a task and keeps its text until it is written.
- An update found at start shows in the status bar instead of opening a dialog.
- Settings takes the place of the file list, with its sections on the left, and
  opens where it was left. Every setting is explained in plain words.
- Every command can be given its own keys, and two commands with the same keys
  say so by name.
- Tab and the down arrow go from the name of a note straight to its text.
- "On this page" follows a long note as it is read.
- Search results show the name of the file, as the file list does.
- Buttons no longer shrink when pressed, and cards no longer rise into place.
- The first screen has two buttons, and shows recent workspaces as a list. A new
  workspace opens on its welcome note.

### Fixed

- An AI tool that adds a task with a due or planned date now gets that date
  written in the note. Before, the date was dropped without a word. It can also
  change or remove a task's dates.
- On a server, an AI tool can add the first event or daily note. Before, it
  failed until the folder had been made by hand.
- With thousands of notes the window no longer freezes after each save, delete,
  move or rename. It stopped for about five seconds with 2,000 notes on a slow
  computer.
- Up to 10,000 notes are read instead of 2,000. Notes beyond the limit could not
  be found by name or by their words, and only Search said so.
- Notes can be found by name at once in a large workspace. Before, Find a note
  said there was no such note until all of them had been read.
- In a short window, or at 200% zoom, Settings is no longer cut off.
- Undo after deleting or moving a note puts the keyboard back on that note.
- A folder that was open stays open when it is moved.
- A collection whose file has a mistake in it says so, and the file is left as
  it is. Before, adding a view replaced the file.
- Screen readers hear a name for the text of a note, and the names of buttons
  match the words on them. Hints in empty fields are easier to read.
- Copy text, Copy path and Copy details did nothing and said "copied". They now
  copy, and say so when they can't.
- "Insert a template" finds the templates, and "Create a workspace…" in the
  workspace menu opens its dialog. "Rename" and "Delete" work from the command
  list.
- A deleted folder goes to the Recycle Bin or Trash, as a note does. Before, it
  was erased with everything in it, although the question spoke of the trash.
  Linux (WSL) folders have no bin, and there the question says so.
- Deleting a note with unsaved changes always asks first, also with the Delete
  key and from the note's menu.
- A shortcut that was changed or removed in Settings stops working. Before, the
  old keys still worked through the app menu, and new keys for renaming,
  deleting and moving between tabs did nothing.
- A single letter can no longer become a shortcut, which made it impossible to
  type.
- The settings with a text field are readable again: their text was one letter
  wide.
- A dialog with a field starts in that field, so the first words are not lost.
- Searching from a tag finds the notes under its nested tags too, as the list
  does.
- A web address on a canvas is checked before it is added.
- Ticking a task in a read-only note says why nothing changed.
- Find and "Replace all" leave alone words the page does not show, such as the
  details at the top of a note.
- Lines in Hebrew, Arabic and other right-to-left scripts read from the right,
  each line on its own. Japanese, Chinese and Thai words are counted properly,
  and marks such as "-" are no longer counted as words.
- The format buttons appear beside the chosen words when the app is zoomed.
- The side panel no longer offers to create a note for a linked picture.
- Short notes no longer scroll.
- Words typed right after naming a note are kept. The editor is no longer
  rebuilt when a note is renamed, and saves and renames of one note take turns.
- Opening Search (Ctrl+Shift+F or its icon) puts the caret in the search field.
- A save that fails shows a notice under the note with the reason and keeps
  trying, instead of a dialog over the writing. A copy that cannot be written no
  longer leaves an empty file.
- Ctrl+B while writing is only bold. Bold, italic, strikethrough and code with
  nothing selected no longer write empty marks into the note.
- Ctrl+/ no longer turns the current line into a hidden comment.
- Settings rows no longer overlap. The find bar follows the light theme, and
  Ctrl+F works wherever the focus is.
- A note changed on disk while the caret is in it shows the new text, so the
  next key no longer overwrites that change.
- Many open tabs no longer crash the window.
- The bottom of the window is no longer cut off when the app is zoomed in, and
  menus open beside their button at any zoom.
- Behind dialogs the dark theme dims the page instead of making it lighter.
- Menus take the keyboard focus when they open, and a second press on the
  button closes them.
- The Delete key only removes a file while the keyboard is in the file list.
  Before, it removed the last chosen note from any page.
- Renaming a note in the file list keeps its `.md` ending, so the note no longer
  drops out of the notes.
- Folders stay open when notes are added, moved or read again.
- A note can be dragged to the top folder.
- Choosing the open note in the file list leaves a page and shows the note.
- "Save and switch" stays in the workspace when a note could not be saved.

## [0.1.10] - 2026-10-08

### Fixed

- Renderer production build (`npm run build`) broken since the appearance
  work landed: `@takenotes/core/appearance/appearance` and
  `@takenotes/core/search/summary` were imported but missing from the
  package `exports` map (unit tests resolve via tsconfig paths, so the
  suite stayed green while the build failed). Both exports added.

### Added

- Appearance controls (Step 9): accent family (violet/blue/graphite), editor font
  (system/serif/mono, offline-safe), persisted whole-app zoom with View-menu and
  keyboard quick-adjust, inline note title toggle, window/tab title naming, native
  window-frame option (restart to apply), and an 800×520 window floor.
- Accessibility baseline: settings tablist keyboard nav, roving tab strip with
  Delete-to-close, arrow-navigable context menus with focus return, keyboard-
  reachable file tree, skip-to-editor link, combobox-pattern palette, single-
  announcement search status, and live-region scoping so counters never announce.
- Measured contrast verification (203-case matrix over the shipped palette),
  12px DOM typography floor, reduced-motion collapse audit, and visible editor
  find-match colors in both themes. No WCAG-cert claim.
- WSL staging pipeline executed (fetch with official SHA verify + stage with
  manifest) and Linux app smoke passes; WSL live Windows gate still pending.
- WSL Connection record (post-MVP, in progress): explicit `{distro,
  linuxUser, status}` store with one-connection-many-workspaces attach/detach
  and `connectionId` on WSL workspaces, friendly connect-error hints
  (roadmap path-error names as UI synonyms over canonical wire codes),
  helper operation allowlisting on both ends of the wire, and fail-closed
  staged-runtime verification before spawn.
  Logic-tested; live Windows gate pending.

## [0.0.9] - 2026-09-22

### Added

- Self-hosted server foundation with owner setup, login sessions, CSRF protection, workspace persistence, and browser note read/update flows.
- Shared CoreNoteService parity seam for native and HTTP note operations, with expanded behavioral contract coverage.
- User-visible partial-index warnings for capped workspace listings and oversized skipped notes.
- Phase 1 architecture, ADR, roadmap, ticket, and blocked Windows/WSL evidence documentation updates.

### Fixed

- Recovery snapshots now use stable workspace identity, survive reopen, and deny cross-workspace reads.
- Native Windows root confinement and shared path safety vectors were tightened.
- App platform/version IPC handlers now enforce sender validation.
- WSL non-interactive user filtering was improved.

## [0.0.8] - 2026-09-19

### Added

- Phase 1 foundation stack through Recovery: service-layer filesystem operations, WSL distro/user discovery, WSL mutation parity, atomic save/conflict handling, split panes/status, parse-once index, Search V1, command registry/Quick Open, and app-data recovery snapshots.
- Recovery History UI with Restore and Copy actions. Recovery snapshots are local app-data state keyed by `workspaceId + relativePath`, throttled during editing, retained for 7 days, and never stored inside workspaces.

### Fixed

- Windows CI fixtures now avoid assuming live WSL distros on generic runners and normalize rebuilt index paths across Windows/POSIX separators.

## [0.0.7] - 2026-09-18

### Fixed

- Packaged launch failures where Chromium's asar file handling reports
  `ERR_FILE_NOT_FOUND` for `dist/renderer/index.html` while Node fs reads
  the same bundle fine (observed v0.0.6: exists=true + full readdir listing
  + on-disk asar intact): ordered renderer fallbacks in `src/main/window.ts`
  — `loadFile` → `loadURL(file:)` → `takenotes://bundle/` served from the
  asar via Node fs — before any error dialog, so one broken Chromium code
  path no longer bricks the app. Normal launches still use `file://` only.
- Missing-bundle report now uses `original-fs` for the on-disk asar size
  (patched `fs.statSync` can report the virtual archive root, 0 bytes) and
  records entry kind (file/directory/missing).

### Added

- `takenotes://` custom-protocol fallback: root-confined to `dist/renderer`,
  GET-only, 404s everything else; scheme privileges (`standard`, `secure`,
  `supportFetchAPI`) declared pre-ready in `src/main/index.ts`. Pure,
  unit-tested confinement (`resolveFileForAppRequest`), MIME map, and URL
  builder in `tests/packaging/renderer-failure-report.test.ts`.

## [0.0.6] - 2026-09-18

### Fixed

- Packaged launch `ERR_FILE_NOT_FOUND` for `dist/renderer/index.html` on
  some Windows installs despite a byte-perfect `app.asar` (12997621 bytes,
  all boot files present): the renderer dir was resolved via fragile
  `__dirname/../../` traversal that breaks silently if the main-bundle
  depth ever changes. It now resolves from the stable `app.getAppPath()`
  anchor (`.../resources/app.asar` → `dist/renderer`) with the legacy
  traversal as fallback (`resolveRendererDir` in `src/main/window.ts`,
  wired in `createWindowIpc`).
- Missing-bundle dialog/log now carry asar size, renderer listing, and
  `mainDir`, so the next screenshot alone distinguishes a truncated asar
  from a misresolved path — no PowerShell/`asar list` needed.

### Added

- `tests/packaging/renderer-failure-report.test.ts`: report contents plus
  `resolveRendererDir` anchor-preferred vs legacy-fallback behavior.

## [0.0.5] - 2026-09-18

### Fixed

- Windows exe still showed the stock Electron icon: `signAndEditExecutable:
  false` skips resedit entirely (icon + metadata). Switched to
  `signExecutable: false` so the icon/metadata are applied while code
  signing stays off until a cert lands.
- `theme-init.js` never shipped (vite drops a non-module `<script src>`
  without emitting it): moved to `public/theme-init.js` so it is copied to
  `dist/renderer/` and covered by the new package gate.
- Missing-bundle dialog now reports the app version, so a mixed install
  (new exe + old `app.asar`) is identifiable from the report alone.
- Release gate `verify-packaged` compared asar paths verbatim and
  false-positived on Windows runners (`path.join` yields `\`
  separators there): now normalizes separators before comparing, and
  prints sample asar entries on failure.

### Added

- `scripts/verify-packaged.mjs` (`npm run verify:packaged`, wired into
  `release.yml` after `package:win`): fails the release if
  `win-unpacked/resources/app.asar` lacks any boot file
  (`dist/renderer/index.html`, `theme-init.js`, main/preload bundles).

### Changed

- CI/release pipelines are Windows-only: dropped the Ubuntu/macOS jobs
  (same logic suite, doubled queue time).

## [0.0.4] - 2026-09-18

### Fixed

- Packaged white screen (`ERR_FILE_NOT_FOUND` for
  `dist/renderer/index.html`): `package:win` now runs `npm run build`
  first so the renderer bundle can never be silently omitted from
  `app.asar`. A missing bundle now shows an error box with the path
  instead of an empty window (`src/main/window.ts`).
- Packaged window/taskbar icon fell back to Electron default:
  `build/icon.png` is now shipped via `extraResources` so
  `resolveWindowIcon()` resolves in the installed app.

## [0.0.3] - 2026-09-18

### Fixed

- Windows launch crash `FATAL:gin/v8_initializer.cc Error loading V8 startup
  snapshot file`: `LoadBrowserProcessSpecificV8Snapshot` fuse back to
  `false` (stock Electron ships no `browser_*` snapshots). Locked by
  `tests/packaging/fuses.test.ts`.

### Added

- App branding: `build/icon.{png,ico,icns}`, NSIS + window icons, titlebar
  mark, theme-aware welcome/About artwork.

## [0.0.2] - 2026-09-17

Windows-first hardening + in-app updates + Windows-only release.

### Fixed

- Windows launch no longer quits silently: menu failure can't block the
  window, startup crashes show an error box with the cause.
- WSL runtime (`node` + `helper.cjs` + `manifest.json`) is now bundled into
  the Windows installer via `extraResources` (was downloaded in CI but never
  shipped); staged `node` keeps its exec bit.

### Added

- In-app software updates (Windows-only, ADR-0006): silent startup check
  (24h cadence, offline-silent) + Help → Check for Updates + palette +
  Settings → About. Download is SHA-256-verified against the release's
  `SHA256SUMS.txt` before the installer launches. Stable channel only.

### Changed

- Release is Windows-only: NSIS installer + portable ZIP
  (`takenotes-<v>-win-x64.exe` / `.zip`). macOS/Linux release jobs,
  builder targets, and `package:mac*`/`package:linux` scripts removed
  (adapters stay parked in `src/`).
- Tests are logic-only: framing, handshake, path validation, helper direct
  round-trip, search, drafts, update-version compare. Removed
  keymap/platform/decoder/NTFS/symlink suites and `audit:*` /
  `test:platform` scripts.

## [0.0.1] - 2026-09-16

First baseline release. Foundation scaffold as below; real-WSL round-trip not yet verified.

### Added

- Foundation scaffold: Electron main/preload/renderer boundaries, Vite +
  esbuild + electron-builder build chain, CodeMirror 6 editor module.
- Windows workspace: folder open, directory list, revisioned read, atomic safe
  write with conflict detection, file create, symlink-escape rejection.
- WSL helper: framed stdio protocol, handshake, workspace open, directory
  list, file read/write/create; bundled-Node staging with verified checksums.
- Version scripts, CI (Ubuntu + Windows), tag-driven release pipeline with
  checksums, ADRs, architecture/security/protocol documentation.
