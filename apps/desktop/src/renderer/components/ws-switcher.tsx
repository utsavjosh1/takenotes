import { useRef, useState, type JSX } from "react";
import { Badge, Button, Dialog, Menu, type MenuItemDef } from "@takenotes/ui/dom";
import type { RecentWorkspaceInfo, WorkspaceInfo } from "@takenotes/contracts/ipc";
import { Icon } from "./icons";
import { workspaceOrigin } from "../status";

type Pending = { run: () => void } | null;

/** Title-bar workspace button. Switching with unsaved notes asks first: Cancel, Discard, Save and switch. */
export function WorkspaceSwitcher({ workspace, recents, dirtyCount, noteCount, onOpenRecent, onOpenFolder, onCreate, onClose, onSaveAll, onDiscardAll }: {
  workspace: WorkspaceInfo;
  recents: RecentWorkspaceInfo[];
  dirtyCount: number;
  noteCount: number;
  onOpenRecent: (id: string) => void;
  onOpenFolder: () => void;
  onCreate: () => void;
  onClose: () => void;
  /** False when a note could not be saved: then the workspace stays open. */
  onSaveAll: () => Promise<boolean>;
  onDiscardAll: () => void;
}): JSX.Element {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [saving, setSaving] = useState(false);
  const saveRef = useRef<HTMLButtonElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const guard = (run: () => void): void => { if (dirtyCount > 0) setPending({ run }); else run(); };
  const origin = workspaceOrigin(workspace.type, workspace.distro, workspace.linuxUser);
  // A recent entry has its own id, so the open workspace is found by name and
  // kind. It is the newest entry; an older one with the same name stays listed.
  const current = recents.findIndex((r) => r.displayName === workspace.displayName && r.type === workspace.type);
  const others = recents.filter((_, i) => i !== current);
  const items: MenuItemDef[] = [
    ...others.map((r) => ({ id: `ws:${r.id}`, label: r.displayName, ...(r.type === "windows-wsl" ? { hint: "WSL" } : {}) })),
    ...(others.length > 0 ? [{ id: "sep-recent", label: "", separator: true }] : []),
    { id: "open", label: "Open a folder…" },
    { id: "create", label: "Create a workspace…" },
    { id: "sep-close", label: "", separator: true },
    { id: "close", label: "Close workspace" },
  ];
  const select = (id: string): void => guard(
    id === "open" ? onOpenFolder : id === "create" ? onCreate : id === "close" ? onClose : () => onOpenRecent(id.slice(3)),
  );
  return (
    <>
      <button ref={button} type="button" className="ws-switch" aria-haspopup="menu" aria-expanded={anchor !== null}
        aria-label={`Workspace, ${workspace.displayName}${origin ? `, ${origin}` : ""}`}
        title={[workspace.displayName, origin, `${noteCount.toLocaleString()} ${noteCount === 1 ? "note" : "notes"}`].filter(Boolean).join("\n")}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())}>
        <span className="ws-name">{workspace.displayName}</span>
        {origin && <Badge>WSL</Badge>}
        <Icon name="chevronDown" className="ws-chev" />
      </button>
      {anchor && <Menu label="Workspaces" trigger={button} anchor={anchor} items={items} onSelect={select} onClose={() => setAnchor(null)} />}
      {pending && (
        <Dialog title="You have unsaved notes" onClose={() => setPending(null)} closeOnBackdrop initialFocus={saveRef}
          footer={<>
            <Button onClick={() => setPending(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => { onDiscardAll(); const p = pending; setPending(null); p.run(); }}>Discard</Button>
            <Button variant="primary" ref={saveRef} pending={saving} pendingLabel="Saving…" onClick={async () => {
              setSaving(true); const ok = await onSaveAll(); setSaving(false);
              const p = pending; setPending(null);
              if (ok) p.run();
            }}>Save and switch</Button>
          </>}>
          <p className="ui-dialog-text">{dirtyCount === 1 ? "One note has" : `${dirtyCount} notes have`} changes that are not saved yet.</p>
        </Dialog>
      )}
    </>
  );
}
