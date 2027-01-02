# Interactions — takenotes

> Earlier desktop interaction reference. For the redesign, follow [components and interaction states](ui-ux/components-and-states.md), including explicit destructive consequences, keyboard/touch alternatives, and truthful persistence states. Do not infer current capabilities from these older notes.

- **Hover:** background shift only, ≤150ms, no long animations.
- **Tree:** single click opens (markdown/text). Chevron toggles folder. Hover
  reveals a `···` button; all else via right-click menu. `F2` inline rename
  (Enter save, Esc cancel, inline error). `Delete` moves a note to the trash
  (no confirm; the toast offers Undo). A folder goes there too, and asks first
  unless it is empty. In Linux (WSL) folders both are permanent and always ask. `→` expand / `←` collapse-or-parent.
- **Tabs:** click activate, middle-click close, drag reorder (native DnD),
  overflow scrolls horizontally. Dirty = `●` + "Unsaved changes" tooltip.
- **Quick open (`Ctrl+P`):** 560–640px modal at ~30% viewport height. Empty
  query shows Recent. Words match in any order and a small typo is forgiven.
  With no match it offers to create the note or look inside the notes.
- **Command palette (`Ctrl+Shift+P`):** same shell as Quick open. Commands that
  can't run now are left out, and come last with the reason once typed.
  Shortcuts right-aligned, muted.
- **Modals/esc hierarchy:** context menu → palette → dialog → inline rename →
  search focus. Esc never destroys draft text. Every dialog also closes by its
  button and by a click outside, and starts on its first field.
- **Questions:** `useAsk()` for yes or no, never `window.confirm`. The button
  says what happens. If it can't be undone, focus starts on Cancel.
- **Toasts:** at the foot, centred, above the status bar and any notice, and
  over dialogs. A plain message stays 4 s and the next one replaces it. One
  with Undo stays 10 s and waits while it is pointed at or has the focus.
  Errors stay until closed. Ordinary success is silent.
- **Conflict:** calm warning bar above editor —
  "changed outside takenotes. [ Reload from disk ] [ Keep my version ]".
  Never a full-screen alarm; draft stays visible.
- **WSL disconnect:** editor content stays; quiet banner with Reconnect.
  Normal connection shows only "Ubuntu · WSL" text — no green badge.
- **Reduce motion:** all transitions collapse to none under
  `prefers-reduced-motion`.
