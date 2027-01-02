import { useRef, type JSX } from "react";
import type { DirectoryEntry } from "@takenotes/contracts/ipc";
import { Button, Dialog } from "@takenotes/ui/dom";
import { editedLabel, noteName, parentDir } from "./types";

/** Closing a tab, or deleting a file or folder, while something in it is unsaved. */
export type UnsavedPrompt =
  | { kind: "tab"; key: string; rel: string }
  | { kind: "entry"; entry: DirectoryEntry; dirty: { key: string; rel: string }[] };

/** Two buttons only: Discard on the left, Save on the right. The close button, Esc and a press outside leave everything open. */
export function UnsavedDialog({ prompt, onClose, onDiscard, onSave }: {
  prompt: UnsavedPrompt;
  onClose: () => void;
  onDiscard: () => void;
  onSave: () => void;
}): JSX.Element {
  const saveRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      title={prompt.kind === "tab" ? "Save before closing?" : "Save before deleting?"}
      onClose={onClose}
      closeOnBackdrop
      initialFocus={saveRef}
      footer={<div className="dirty-prompt-actions"><Button variant="destructive" onClick={onDiscard}>Discard changes</Button><Button variant="primary" ref={saveRef} onClick={onSave}>Save</Button></div>}
    >
      {prompt.kind === "tab" ? (
        <p className="ui-dialog-text">“{noteName(prompt.rel)}” has changes that are not saved yet.</p>
      ) : (
        <p className="ui-dialog-text">{prompt.dirty.length === 1 ? `“${noteName(prompt.dirty[0]!.rel)}” has changes that are not saved yet.` : `${prompt.dirty.length} open notes in “${prompt.entry.name}” have changes that are not saved yet.`}</p>
      )}
    </Dialog>
  );
}

export function FileDetailsDialog({ doc, words, mtimeMs, onClose }: {
  doc: { relativePath: string; content: string };
  words: number;
  mtimeMs: number | undefined;
  onClose: () => void;
}): JSX.Element {
  const rows: Array<[string, string]> = [
    ["Name", noteName(doc.relativePath)],
    ["Folder", parentDir(doc.relativePath) || "Top folder"],
    ["Edited", editedLabel(mtimeMs).replace(/^Edited (.)/, (_m, c: string) => c.toUpperCase())],
    ["Size", `${new Blob([doc.content]).size.toLocaleString()} bytes`],
    ["Words", words.toLocaleString()],
  ];
  return (
    <Dialog title="File details" onClose={onClose} closeOnBackdrop footer={<Button onClick={onClose}>Close</Button>}>
      <dl className="pair-preview">{rows.map(([k, v]) => (<span key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{v}</dd></span>))}</dl>
    </Dialog>
  );
}
