# States — takenotes

> Earlier desktop copy reference. Use the proposed [state inventory and copy contracts](ui-ux/components-and-states.md#3-required-state-inventory-and-copy) for new UI. In particular, never claim unsaved text is safe locally unless durable recovery has actually succeeded.

Sentence case. Short, direct, human. Every error: what happened, is work safe,
what to do.

- **First run:** "Welcome to takenotes / Your notes stay plain text files you
  own." + [ Create a workspace ] [ Open a folder I already have ] and what a
  workspace is. Later: [ Open a folder ] first, then Recent. A new workspace
  opens on its welcome note.
- **Empty workspace:** "No notes yet. Notes you add show up here."
- **Empty editor:** "No note open" + `Ctrl+P Find a note` · `Ctrl+N New note`.
- **Loading:** workspace open → still grey lines in the sidebar; WSL connect →
  "Connecting to Ubuntu…" (first run: "Preparing takenotes for Ubuntu…",
  details behind Show details). Note open is instant; search streams partials.
- **Save:** status text only — Saving… → Saved HH:MM:SS / Unsaved ● / Conflict /
  Error. No save toasts.
- **Conflict:** warning bar, not modal. Reload compares hash; Keep overwrites
  expected revision with disk hash then saves.
- **Missing/large/encoding:** editor region shows calm panel with path + reason
  + [ Close tab ] / [ Reveal ]. `TOO_LARGE` (>10 MiB), `UNSUPPORTED_ENCODING`
  (non-UTF-8) come from main errors verbatim, wrapped in human copy.
- **Notices about a note** (changed elsewhere, deleted, protected, could not
  save, unsaved draft) sit under the note, the safest way forward first. They
  never move the text and never cover it.
- **Empty pages:** each says what will show up there and how to start: "A clear
  day", "No tasks yet", "No tags yet", "No details yet", "No collections yet",
  "Nothing to show" (graph), "An empty canvas".
- **Damaged canvas:** "This canvas can’t be read". The file stays as it is until
  "Start an empty canvas" is pressed.
- **WSL failure:** banner "Ubuntu disconnected — your unsaved changes are safe
  locally. [ Reconnect ]" + Show details (distro, helper/protocol version,
  error code, log path).
- **Toasts (only):** connection lost, save failed, moved to the trash
  (with Undo), copied, permission denied. "Copied" shows only once it is true.
