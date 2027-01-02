# Layout

How the desktop window is put together. Every size below is a token in
`packages/ui/src/theme.ts`; change it there, not here.

```
┌──────────────────────────────────────────────────────────┐
│ Title bar 40: workspace      Find a note…    panel · New │
├────┬───────────┬──────────────────────────┬──────────────┤
│rail│ sidebar   │ tabs 36                  │ side panel   │
│ 48 │ 248       ├──────────────────────────┤ 300          │
│    │ (200–360) │ note, 760 wide           │              │
├────┴───────────┴──────────────────────────┴──────────────┤
│ Status bar 26: save state, problems     History · words  │
└──────────────────────────────────────────────────────────┘
```

- **Title bar.** The workspace name opens the list of workspaces. A badge shows
  only for a Linux (WSL) folder. "Find a note…" is at most 380 wide and gives
  way first. The side panel button shows only while a note is showing. 138 stays
  clear on the right for the Windows buttons, 78 on the left for macOS.
- **Rail.** Files, Search, Favourites / Today, Tasks, Calendar / Tags,
  Collections, Graph. Settings at the foot. One place looks active. One Tab
  stop, arrow keys inside.
- **Sidebar.** Files, Search or Favourites. Everything else is a page in the
  note column. 200 to 360 wide: drag its edge, or use the arrow keys on it.
  - *Files.* The open note is always on screen: its folder opens and its row
    scrolls into view. Names are typed where the entry will be. Reading the
    files again keeps the folders as they are.
  - *Search.* Notes named like the search first, then the ones changed last.
    Three lines a note, as plain words. Options wait behind Filters. The star
    keeps the search.
  - *Favourites.* Favourites, then saved searches, then recent notes.
- **Status bar.** Says how the writing is, then only what is wrong. Nothing that
  is fine and nothing said elsewhere.
- **Focus mode** (`Ctrl+.`) leaves only the page.

## Window widths

Widths are CSS px after the zoom inside the app (`shell-layout.ts`), so a 1280
window at 200% behaves like a 640 one. The smallest window is 800×520.

| Room | Sidebar | Side panel |
| --- | --- | --- |
| 1200 and up | beside the note | beside the note |
| 900 to 1199 | beside the note | slides over from the right |
| under 900 | slides over from the rail | slides over from the right |

A sliding panel starts closed and only one is open at a time. It closes when a
note opens, on Esc, on a press outside, and when Tab moves on to the note. Focus
goes back to whatever opened it. What is remembered for wide windows is left alone.
