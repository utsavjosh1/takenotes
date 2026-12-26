import type { JSX } from "react";
import { Button, Dialog, Notice, Progress } from "@takenotes/ui/dom";
import type { UpdateDialogState } from "../hooks/use-updates";

const mb = (bytes: number): string => (bytes / 1048576).toFixed(0);

/** Pure view over the update state machine owned by useUpdates. */
export function UpdateDialog({ dialog, version, onClose, onDownload, onCheck }: {
  dialog: UpdateDialogState;
  version: string;
  onClose: () => void;
  onDownload: () => void;
  onCheck: () => void;
}): JSX.Element {
  const { phase } = dialog;
  const dismissible = phase !== "downloading" && phase !== "verifying" && phase !== "launching";
  const footer = phase === "available" ? <>
    <Button onClick={onClose}>Later</Button>
    <Button variant="primary" onClick={onDownload}>Download and install</Button>
  </> : phase === "error" ? <>
    <Button onClick={onClose}>Close</Button>
    <Button variant="primary" onClick={onCheck}>Check again</Button>
  </> : phase === "checking" ? <Button onClick={onClose}>Cancel</Button>
    : phase === "uptodate" ? <Button onClick={onClose}>Close</Button> : undefined;
  return <Dialog title="Update takenotes" onClose={onClose} dismissible={dismissible} closeOnBackdrop footer={footer}>
    <div className="dialog-stack">
      {phase === "checking" && <p role="status">Checking for updates…</p>}
      {phase === "uptodate" && <p role="status">You have the latest version, {version}.</p>}
      {phase === "error" && dialog.error && <Notice tone="danger" announcement="assertive" title="Couldn’t update takenotes">{dialog.error}</Notice>}
      {phase === "available" && <>
        <p>Version {dialog.latest} is ready. You have {version}.</p>
        {dialog.notes && <pre className="update-notes">{dialog.notes.slice(0, 800)}</pre>}
        <p className="supporting-copy">The download is checked before it runs. Windows may still show a warning, because this build isn’t signed.</p>
      </>}
      {phase === "downloading" && <>
        <p role="status">{dialog.total ? `Downloading, ${mb(dialog.received)} of ${mb(dialog.total)} MB` : `Downloading, ${mb(dialog.received)} MB so far`}</p>
        <Progress label="Download" {...(dialog.total ? { value: dialog.received, max: dialog.total } : {})} />
      </>}
      {phase === "verifying" && <p role="status">Checking the download…</p>}
      {phase === "launching" && <p role="status">The installer is open. takenotes closes when it starts.</p>}
    </div>
  </Dialog>;
}
