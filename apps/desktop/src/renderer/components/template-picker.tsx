import { useEffect, useId, useMemo, useState, type JSX } from "react";
import { Button, Dialog, Input } from "@takenotes/ui/dom";
import { paletteMove } from "@takenotes/ui";
import { fuzzyScore } from "@takenotes/core/commands/palette";
import { listNoteTemplates } from "@takenotes/core/productivity/templates";
import { noteName } from "./types";

/** Lists the notes in the template folder. Reading and filling one in happens
 * upstream; this only says which. */
export function TemplatePicker({ allPaths, templateFolder, onPick, onClose }: {
  allPaths: string[];
  templateFolder: string;
  onPick: (relativePath: string) => void;
  onClose: () => void;
}): JSX.Element {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listId = useId();
  const templates = useMemo(() => listNoteTemplates(allPaths, templateFolder), [allPaths, templateFolder]);
  const found = useMemo(() => (query.trim()
    ? templates.map((rel) => ({ rel, score: fuzzyScore(noteName(rel), query) })).filter((t) => t.score >= 0).sort((a, b) => b.score - a.score).map((t) => t.rel)
    : templates), [templates, query]);
  const active = Math.min(index, Math.max(0, found.length - 1));
  const picked = found[active];
  useEffect(() => { document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active, listId]);
  if (templates.length === 0) {
    return (
      <Dialog title="Insert a template" onClose={onClose} closeOnBackdrop footer={<Button onClick={onClose}>Close</Button>}>
        <p className="ui-dialog-text">{templateFolder
          ? <>There are no templates yet. Any note in the <strong>{templateFolder}</strong> folder is a template.</>
          : "There is no template folder yet. Choose one in Settings."}</p>
      </Dialog>
    );
  }
  return (
    <Dialog title="Insert a template" onClose={onClose} closeOnBackdrop
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!picked} onClick={() => picked && onPick(picked)}>Insert template</Button></>}>
      <div className="dialog-stack">
        <Input role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={picked ? `${listId}-${active}` : undefined}
          aria-label="Find a template" placeholder="Find a template…" value={query}
          onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
          onKeyDown={(e) => {
            const next = paletteMove(active, found.length, e.key);
            if (next !== null) { e.preventDefault(); setIndex(next); }
            else if (e.key === "Enter" && picked && !e.nativeEvent.isComposing) { e.preventDefault(); onPick(picked); }
          }} />
        <div className="pick-list" role="listbox" id={listId} aria-label="Templates">
          {found.length === 0 && <p className="supporting-copy" role="status">No template by that name.</p>}
          {found.map((rel, i) => (
            <div key={rel} id={`${listId}-${i}`} role="option" aria-selected={i === active} className="pick-row"
              onClick={() => setIndex(i)} onDoubleClick={() => onPick(rel)}>{noteName(rel)}</div>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
