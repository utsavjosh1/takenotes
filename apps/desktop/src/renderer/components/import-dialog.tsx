import { useState, type JSX } from "react";
import { Button, Dialog, Icon, Notice } from "@takenotes/ui/dom";
import { getBridge } from "../bridge";
import type { ImportPreview, ImportSummary } from "../../preload/index";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function capped<T>(rows: T[]): { shown: T[]; extra: number } {
  return rows.length > 30 ? { shown: rows.slice(0, 30), extra: rows.length - 30 } : { shown: rows, extra: 0 };
}

const count = (n: number, word: string): string => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

function FileList({ title, from, rows, extra }: { title: string; from: string; rows: [string, string][]; extra: number }): JSX.Element | null {
  if (rows.length === 0) return null;
  return <table className="kbd-table">
    <thead><tr><th scope="col">{title}</th><th scope="col">{from}</th></tr></thead>
    <tbody>
      {rows.map(([name, detail], i) => <tr key={`${name}-${i}`}><td>{name}</td><td>{detail}</td></tr>)}
      {extra > 0 && <tr><td colSpan={2}>and {extra.toLocaleString()} more</td></tr>}
    </tbody>
  </table>;
}

export function ImportDialog({ workspaceId, attachmentLocation, attachmentFolder, onClose, onDone }: {
  workspaceId: string;
  attachmentLocation: string;
  attachmentFolder: string;
  onClose: () => void;
  onDone: () => void;
}): JSX.Element {
  const [phase, setPhase] = useState<"choose" | "preview" | "done">("choose");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = (mode: "files" | "folder"): void => {
    const bridge = getBridge();
    if (!bridge) { setError("Files can only be opened in the takenotes app."); return; }
    setBusy(true);
    setError(null);
    void bridge.import.pick(workspaceId, { mode, attachmentLocation, attachmentFolder }).then((res) => {
      setBusy(false);
      if (!res.ok) {
        if (res.error.code !== "CANCELLED") setError(res.error.message);
        return;
      }
      setPreview(res.result);
      setPhase("preview");
    });
  };

  const confirm = (): void => {
    const bridge = getBridge();
    if (!bridge || !preview) return;
    setBusy(true);
    setError(null);
    void bridge.import.confirm(workspaceId, preview.token).then((res) => {
      setBusy(false);
      if (!res.ok) { setError(res.error.message); return; }
      setSummary(res.result);
      setPhase("done");
    });
  };

  const notes = preview ? capped(preview.notes) : null;
  const attachments = preview ? capped(preview.attachments) : null;
  const unmapped = preview ? capped(preview.unmapped) : null;
  const total = preview?.notes.length ?? 0;
  const pictures = preview?.attachments.length ?? 0;

  const footer = phase === "choose" ? <Button onClick={onClose}>Cancel</Button>
    : phase === "preview" ? <>
      <Button disabled={busy} onClick={() => { setPreview(null); setError(null); setPhase("choose"); }}>Back</Button>
      <Button variant="primary" disabled={total === 0} pending={busy} pendingLabel="Importing…" onClick={confirm}>{total === 0 ? "Import" : `Import ${count(total, "note")}`}</Button>
    </> : <Button variant="primary" onClick={() => { onDone(); onClose(); }}>Done</Button>;

  return (
    <Dialog title="Import notes" size="wide" onClose={phase === "done" ? () => { onDone(); onClose(); } : onClose} dismissible={!busy} closeOnBackdrop footer={footer}>
      <div className="dialog-stack">
        {error && <Notice tone="danger" announcement="assertive" title="Couldn’t import">{error}</Notice>}
        {phase === "choose" && (<>
          <p>Notes, web pages and Textbundle files become notes here. Pictures come with them. Nothing you have is overwritten: a note with a name you already use gets a new one.</p>
          <div className="tn-actions">
            <Button size="lg" disabled={busy} onClick={() => pick("files")}><Icon name="file" size="sm" />{busy ? "Reading…" : "Import files…"}</Button>
            <Button size="lg" disabled={busy} onClick={() => pick("folder")}><Icon name="folder" size="sm" />{busy ? "Reading…" : "Import a folder…"}</Button>
          </div>
        </>)}
        {phase === "preview" && preview && (<>
          <p>{total === 0
            ? "There is nothing to import here. Only notes, web pages and Textbundle files can become notes."
            : `${count(total, "note")}${pictures > 0 ? ` and ${count(pictures, "other file")}` : ""} will be added to this workspace. Nothing is overwritten.`}</p>
          {notes && <FileList title="Notes" from="From" rows={notes.shown.map((n) => [n.targetPath, n.sourceRel])} extra={notes.extra} />}
          {attachments && <FileList title="Pictures and files" from="Size" rows={attachments.shown.map((a) => [a.targetPath, formatBytes(a.bytes)])} extra={attachments.extra} />}
          {unmapped && <FileList title="Links that stay as they are" from="In" rows={unmapped.shown.map((u) => [u.ref, u.note])} extra={unmapped.extra} />}
          {preview.warnings.map((w, i) => <p className="inline-error" key={i}>{w}</p>)}
          {preview.skipped.map((s, i) => <p className="supporting-copy" key={i}>Left out: {s.rel}. {s.reason}.</p>)}
        </>)}
        {phase === "done" && summary && (<>
          <p role="status">{count(summary.notes, "note")}{summary.attachments > 0 && ` and ${count(summary.attachments, "other file")}`} {summary.notes + summary.attachments === 1 ? "was" : "were"} imported.</p>
          {summary.errors.map((e, i) => <p className="inline-error" key={i}>{e.target}: {e.message}</p>)}
        </>)}
      </div>
    </Dialog>
  );
}
