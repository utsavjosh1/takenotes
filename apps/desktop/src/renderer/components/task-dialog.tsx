import { useState, type JSX } from "react";
import { Button, Dialog, Input, Segment, TextField } from "@takenotes/ui/dom";
import { formatTaskLine } from "@takenotes/core/productivity/tasks";
import type { TaskCaptureTarget } from "@takenotes/core/productivity/tasks";

export type CaptureKind = "task" | "bullet" | "note";
export type NewTaskInput = { text: string; due?: string; /** `YYYY-MM-DD` or `YYYY-MM-DD HH:MM`, written as @scheduled(...). */ scheduled?: string; target?: TaskCaptureTarget; kind?: CaptureKind };
type Dest = "task" | "inbox" | "daily" | "note";

const DESTS = [{ id: "task", label: "Task" }, { id: "inbox", label: "Inbox" }, { id: "daily", label: "Today’s note" }, { id: "note", label: "New note" }] satisfies { id: Dest; label: string }[];

/** Adds a line somewhere without leaving the note. It stays open, with what
 * was typed, until the line is in its file. */
export function TaskDialog({ target, onSubmit, onClose }: {
  target: TaskCaptureTarget;
  /** False when nothing was added. */
  onSubmit: (input: NewTaskInput) => Promise<boolean>;
  onClose: () => void;
}): JSX.Element {
  const [dest, setDest] = useState<Dest>("task");
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (): Promise<void> => {
    if (busy) return;
    const line = text.trim();
    if (!line) { setError("Write something first."); return; }
    let input: NewTaskInput;
    if (dest === "task") {
      try {
        formatTaskLine(text, due || undefined);
      } catch {
        setError("That due date isn’t a day. Pick another one.");
        return;
      }
      input = { text: line, ...(due ? { due } : {}), target, kind: "task" };
    } else input = dest === "note" ? { text: line, kind: "note" } : { text: line, target: dest, kind: "bullet" };
    setBusy(true);
    const added = await onSubmit(input);
    setBusy(false);
    if (added) onClose();
  };
  const onEnter = (e: React.KeyboardEvent): void => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); }
  };
  return (
    <Dialog
      title="Add to your notes"
      onClose={onClose}
      closeOnBackdrop
      unsavedInput={text.trim() !== ""}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" pending={busy} onClick={() => void submit()}>Add</Button></>}
    >
      <div className="dialog-stack">
        <Segment label="Where it goes" value={dest} options={DESTS} onChange={(d) => { setDest(d); setError(null); }} />
        <TextField label={dest === "task" ? "Task" : "Text"} value={text} error={error ?? undefined}
          onChange={(e) => { setText(e.target.value); setError(null); }} onKeyDown={onEnter} />
        {dest === "task" && (
          <label className="tn-field">
            <span className="tn-field-label">Due <span className="supporting-copy">Optional</span></span>
            <Input type="date" value={due} onChange={(e) => { setDue(e.target.value); setError(null); }} onKeyDown={onEnter} />
          </label>
        )}
        <p className="supporting-copy">
          {dest === "daily" ? "Goes at the end of today’s note."
            : dest === "task" ? (target === "daily" ? "Goes at the end of today’s note, as a task." : "Goes at the end of your Inbox note, as a task.")
            : dest === "note" ? "Makes a new note with this text."
            : "Goes at the end of your Inbox note."}
        </p>
      </div>
    </Dialog>
  );
}
