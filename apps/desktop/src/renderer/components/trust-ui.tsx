import { useMemo, useRef, type JSX } from "react";
import { Button, Dialog, Notice } from "@takenotes/ui/dom";
import { sideBySide } from "@takenotes/core/save/decisions";
import type { CompareState } from "../hooks/use-documents";
import type { TabState } from "./types";

/** Notices and dialogs for the trust layer. The decisions live in core/save/decisions; these only show them.
 * Notices sit under the note and put the safest way forward first. */

export function ConflictBanner({ onCompare, onKeepMine, onUseOther }: { onCompare: () => void; onKeepMine: () => void; onUseOther: () => void }): JSX.Element {
  return <Notice className="pane-notice" tone="warning" announcement="assertive" title="This note changed somewhere else."
    actions={<>
      <Button variant="primary" onClick={onUseOther}>Use the other one</Button>
      <Button onClick={onCompare}>Compare</Button>
      <Button onClick={onKeepMine}>Keep mine</Button>
    </>}>
    You have changes here too, so nothing was merged. Both versions are safe, and the one you don’t pick goes to history.
  </Notice>;
}

export function DeletedBanner({ onSaveAsNew, onRestore, onClose }: { onSaveAsNew: () => void; onRestore: () => void; onClose: () => void }): JSX.Element {
  return <Notice className="pane-notice" tone="danger" announcement="assertive" title="This note was deleted outside takenotes."
    actions={<>
      <Button variant="primary" onClick={onRestore}>Restore note</Button>
      <Button onClick={onSaveAsNew}>Save as new note</Button>
      <Button onClick={onClose}>Close</Button>
    </>}>
    Your text is still here. Nothing is saved until you choose.
  </Notice>;
}

export function ReadOnlyBanner({ onCopy }: { onCopy: () => void }): JSX.Element {
  return <Notice className="pane-notice" tone="warning" announcement="polite" title="This note can’t be changed here."
    actions={<Button variant="primary" onClick={onCopy}>Copy to a new note</Button>}>
    The file is protected. Your edits stay on screen until you copy them.
  </Notice>;
}

export function DisconnectedBanner({ detail, onCopyDetails, onReconnect }: { detail: string; onCopyDetails: () => void; onReconnect: () => void }): JSX.Element {
  return <Notice className="pane-notice" tone="danger" announcement="assertive" title="The connection is down."
    actions={<>
      <Button variant="primary" onClick={onReconnect}>Reconnect</Button>
      <Button onClick={onCopyDetails}>Copy details</Button>
    </>}>
    Keep writing. Changes save when it comes back. <details><summary>Details</summary>{detail}</details>
  </Notice>;
}

export function RenamePreviewDialog({ from, to, summary, onGo, onCancel }: { from: string; to: string; summary: string; onGo: () => void; onCancel: () => void }): JSX.Element {
  const goRef = useRef<HTMLButtonElement>(null);
  return <Dialog title="Rename this note?" onClose={onCancel} closeOnBackdrop initialFocus={goRef}
    footer={<>
      <Button onClick={onCancel}>Cancel</Button>
      <Button ref={goRef} variant="primary" onClick={onGo}>Rename</Button>
    </>}>
    <div className="dialog-stack">
      <p><strong>{from}</strong> becomes <strong>{to}</strong>.</p>
      <p>{summary}</p>
    </div>
  </Dialog>;
}

/** Not a dialog: writing goes on while it shows. */
export function SaveFailedNotice({ failure, busy, onRetry, onCopy, onCopyText }: { failure: NonNullable<TabState["saveError"]>; busy: boolean; onRetry: () => void; onCopy: () => void; onCopyText: () => void }): JSX.Element {
  return <Notice className="pane-notice" tone="danger" announcement="assertive" title="Could not save."
    actions={<>
      <Button variant="primary" aria-disabled={busy || undefined} onClick={() => { if (!busy) onRetry(); }}>Try again</Button>
      {failure.full ? <Button onClick={onCopyText}>Copy text</Button> : <Button onClick={onCopy}>Copy to a new note</Button>}
    </>}>
    {failure.cause} <details><summary>Details</summary>{failure.message}</details>
  </Notice>;
}

export function CompareDialog({ compare, name, onKeepMine, onUseOther, onClose }: { compare: CompareState; name: string; onKeepMine: () => void; onUseOther: () => void; onClose: () => void }): JSX.Element {
  const rows = useMemo(() => sideBySide(compare.mine, compare.theirs), [compare.mine, compare.theirs]);
  return <Dialog title={`Compare ${name}`} size="wide" onClose={onClose} closeOnBackdrop
    footer={<>
      <Button onClick={onClose}>Close</Button>
      <Button onClick={onKeepMine}>Keep mine</Button>
      <Button variant="primary" onClick={onUseOther}>Use the other one</Button>
    </>}>
    <div className="compare-grid" role="table" aria-label="Your version beside the other version">
      <div className="compare-head" role="row"><span role="columnheader">Mine</span><span role="columnheader">The other one</span></div>
      {rows.map((r, i) => <div key={i} className="compare-row" role="row">
        <pre role="cell" className={`compare-cell${r.left ? ` compare-${r.left.kind}` : " compare-empty"}`}>{r.left?.text ?? ""}</pre>
        <pre role="cell" className={`compare-cell${r.right ? ` compare-${r.right.kind}` : " compare-empty"}`}>{r.right?.text ?? ""}</pre>
      </div>)}
    </div>
  </Dialog>;
}
