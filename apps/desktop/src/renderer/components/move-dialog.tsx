import { useEffect, useId, useMemo, useState, type JSX } from "react";
import type { DirectoryEntry, WorkspaceInfo } from "@takenotes/contracts/ipc";
import { fuzzyScore } from "@takenotes/core/commands/palette";
import { moveClash, moveTargets, type MoveItem } from "@takenotes/core/explorer/move";
import { brokenByMove, moveWarning } from "@takenotes/core/save/rename-impact";
import { isWslKind } from "@takenotes/platform/filesystem";
import { paletteMove } from "@takenotes/ui";
import { Button, Dialog, Input } from "@takenotes/ui/dom";
import { workspaceIndex } from "../index/workspace-index";
import { fileName, noteName } from "./types";

const TOP = "Top folder";

/** Asks which folder these go to. Nothing is chosen until something is typed or
 * pressed, so Enter alone never moves a note. */
export function MoveDialog({ workspace, rels, files, folders, updateLinks, onMove, onClose }: {
  workspace: WorkspaceInfo;
  rels: string[];
  files: DirectoryEntry[];
  folders: string[];
  updateLinks: boolean;
  onMove: (dir: string) => void;
  onClose: () => void;
}): JSX.Element {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(-1);
  const listId = useId();
  const items = useMemo<MoveItem[]>(() => { const dirs = new Set(folders); return rels.map((path) => ({ path, folder: dirs.has(path) })); }, [rels, folders]);
  const targets = useMemo(() => moveTargets(folders, items), [folders, items]);
  const found = useMemo(() => (query.trim()
    ? targets.map((dir) => ({ dir, score: fuzzyScore(dir || TOP, query) })).filter((t) => t.score >= 0).sort((a, b) => b.score - a.score).map((t) => t.dir)
    : targets), [targets, query]);
  const active = Math.min(index, found.length - 1);
  const picked = found[active];
  const clash = useMemo(() => (picked === undefined ? null : moveClash(picked, items, [...files.map((f) => f.relativePath), ...folders])), [picked, items, files, folders]);
  // Linux folders keep their links as they are: only the app's own file access rewrites them.
  const willUpdate = updateLinks && !isWslKind(workspace.type);
  const warning = useMemo(() => (picked === undefined ? null
    : moveWarning(brokenByMove(workspaceIndex.edges(workspace.workspaceId), files.map((f) => f.relativePath), items, picked, willUpdate))), [picked, workspace, files, items, willUpdate]);
  useEffect(() => { document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active, listId]);
  const go = (dir: string | undefined): void => { if (dir !== undefined && clash === null) onMove(dir); };
  const what = rels.length === 1 ? `“${noteName(rels[0]!)}”` : `${rels.length} items`;
  if (targets.length === 0) {
    return (
      <Dialog title={`Move ${what}`} onClose={onClose} closeOnBackdrop footer={<Button onClick={onClose}>Close</Button>}>
        <p className="ui-dialog-text">There is no other folder yet. Make one with the New folder button above the file list.</p>
      </Dialog>
    );
  }
  return (
    <Dialog title={`Move ${what}`} onClose={onClose} closeOnBackdrop
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={picked === undefined || clash !== null} onClick={() => go(picked)}>Move</Button></>}>
      <div className="dialog-stack">
        <Input role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={picked === undefined ? undefined : `${listId}-${active}`}
          aria-label="Find a folder" placeholder="Find a folder…" value={query}
          onChange={(e) => { setQuery(e.target.value); setIndex(e.target.value.trim() ? 0 : -1); }}
          onKeyDown={(e) => {
            // Home and End stay with the words being typed.
            const next = e.key === "Home" || e.key === "End" ? null : paletteMove(active, found.length, e.key);
            if (next !== null) { e.preventDefault(); setIndex(next); }
            else if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); go(picked); }
          }} />
        <div className="pick-list" role="listbox" id={listId} aria-label="Folders">
          {found.length === 0 && <p className="supporting-copy" role="status">No folder by that name.</p>}
          {found.map((dir, i) => (
            <div key={dir} id={`${listId}-${i}`} role="option" aria-selected={i === active} className="pick-row" dir="auto"
              onClick={() => setIndex(i)} onDoubleClick={() => { if (i === active) go(dir); }}>{dir || TOP}</div>
          ))}
        </div>
        {clash !== null
          ? <p className="tn-field-error" role="alert">{picked ? `“${fileName(picked)}”` : "The top folder"} already has something named “{noteName(clash)}”.</p>
          : warning && <p className="supporting-copy" role="status">{warning}</p>}
      </div>
    </Dialog>
  );
}
