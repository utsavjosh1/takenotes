import { useRef, type JSX } from "react";
import type { DirectoryEntry } from "@takenotes/contracts/ipc";
import { Button, Dialog } from "@takenotes/ui/dom";
import { editedLabel, fileName, parentDir } from "./types";

/** Closing a tab, or deleting a file or folder, while something in it is unsaved. */
export type UnsavedPrompt =
  | { kind: "tab"; key: string; rel: string }
  | { kind: "entry"; entry: DirectoryEntry; dirty: { key: string; rel: string }[] };

/** Two buttons only: Discard on the left, Save on the right. The close button and Esc leave everything open. */
export function UnsavedDialog({ prompt, onClose, onDiscard, onSave }: {
  prompt: UnsavedPrompt;
  onClose: () => void;
  onDiscard: () => void;
  onSave: () => void;
}): JSX.Element {
  const saveRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      title="Unsaved changes"
      onClose={onClose}
      initialFocus={saveRef}
      footer={<div className="dirty-prompt-actions"><Button variant="destructive" onClick={onDiscard}>Discard changes</Button><Button variant="primary" ref={saveRef} onClick={onSave}>Save</Button></div>}
    >
      {prompt.kind === "tab" ? (
        <p>{fileName(prompt.rel)} has unsaved changes. Save before closing? Your edits are still safe.</p>
      ) : (
        <p>{prompt.dirty.length === 1 ? `${fileName(prompt.dirty[0]!.rel)} has unsaved changes.` : `${prompt.dirty.length} open notes under ${prompt.entry.name} have unsaved changes.`} Save before deleting? Cancel keeps everything open.</p>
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
    ["Name", fileName(doc.relativePath).replace(/\.md$/i, "")],
    ["Folder", parentDir(doc.relativePath) || "Top folder"],
    ["Edited", editedLabel(mtimeMs)],
    ["Size", `${new Blob([doc.content]).size.toLocaleString()} bytes`],
    ["Words", String(words)],
  ];
  return (
    <Dialog title="File details" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      <dl className="pair-preview">{rows.map(([k, v]) => (<span key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{v}</dd></span>))}</dl>
    </Dialog>
  );
}
