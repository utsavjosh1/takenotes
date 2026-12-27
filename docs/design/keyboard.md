# Keyboard — takenotes

> Earlier desktop shortcut reference, not a browser/mobile binding contract. The [UI/UX guide](ui-ux/README.md) requires labels from the platform keymap and native/browser-safe alternatives. Check `packages/platform/src/keymap.ts` for actual bindings.

| Keys | Action |
|---|---|
| `Ctrl+N` | New note |
| `Ctrl+P` / `Ctrl+O` | Find a note |
| `Ctrl+Shift+P` | Commands |
| `Ctrl+S` | Save |
| `Ctrl+W` | Close tab |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous tab |
| `Ctrl+B` | Toggle sidebar |
| `Ctrl+\` | Toggle side panel |
| `Ctrl+.` | Focus mode. `Ctrl+\` or opening Search there ends it and shows the panel |
| `Ctrl+,` | Settings |
| `Ctrl+F` | Find in note (CodeMirror search) |
| `F2` | Rename: the open note while writing, the chosen file in the list |
| `Delete` | Move the note or folder to the trash. A folder with something in it asks first. Only while the keyboard is in the file list |
| `↑ ↓ → ← Enter` | Tree + palette navigation |
| Letters, `Home`, `End` | In the file list: jump to a name, the first row, the last row |
| `↓` / `Enter` | In the search field: go to the results / open the first one |
| `↑` `↓` `Home` `End` | In the lists on Tags, Collections and Details: move. The list is one Tab stop |
| `↑ ↓ → ←`, `Enter` | On the graph: to the nearest note that way, open it. On a canvas: to the nearest card, choose it, and once more to edit or open it |
| `Alt+↑ ↓ → ←`, `Delete`, `Esc` | On a canvas: move the card, remove it (with Undo), choose nothing |
| `↑ ↓`, `Enter` | In the template list and version history: move, choose |
| `Esc` | Close topmost transient layer |

Every command can get other keys, or none, in Settings, Hotkeys. Keys need
`Ctrl` or `Alt`, or are a function key, and the ones for copying, pasting and
undoing are refused. A key taken from a command does nothing any more, also
through the app menu.

Notes: `Ctrl+K` was considered for palette but conflicts with link insertion
conventions; palette stays on `Ctrl+Shift+P`. `Ctrl+.` chosen for focus mode
after checking VS Code (`breadcrumb`) and browser (no default) conflicts —
exposed in palette regardless. All shortcuts listed in palette + Shortcuts
settings tab. Tab order: title-bar search → rail → sidebar → tabs → editor →
status. Every focusable element has an accent focus ring in both themes.
