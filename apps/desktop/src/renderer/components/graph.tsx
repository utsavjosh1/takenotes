/** The Graph page: notes as dots, links as lines. `core/graph/model` decides
 * what is on it and where; this only draws it. */
import { useDeferredValue, useMemo, useRef, useState, type JSX, type KeyboardEvent } from "react";
import { Button, Checkbox, EmptyState, IconButton, Input, Popover, Segment } from "@takenotes/ui/dom";
import {
  buildGraph, colorGroups, filterGraph, layoutSpread, localSubgraph, MAX_GRAPH_DEPTH, type GraphModel, type GraphNode,
} from "@takenotes/core/graph/model";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import type { Edge } from "@takenotes/core/index/edges";
import { usePageMemory } from "../hooks/use-page-memory";
import { nearestTowards, usePanZoom } from "../hooks/use-pan-zoom";
import { Icon } from "./icons";
import { noteName } from "./types";
import { ZoomControl } from "./zoom-control";

/** Theme colours for groups, as `var()`: they only work in inline `style`. */
const GROUP_COLORS = ["var(--graph-1)", "var(--graph-2)", "var(--graph-3)", "var(--graph-4)", "var(--graph-5)", "var(--graph-6)"];
const isNote = (n: GraphNode): boolean => n.ghost !== true && n.attachment !== true;
const nameOf = (n: GraphNode): string => (isNote(n) ? noteName(n.id) : n.label);
const many = (n: number, one: string): string => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

const radius = (n: GraphNode): number => 5 + Math.min(n.inDegree, 8) * 1.25;

/** Notes whose name fits without covering a dot or another name. The open note
 * comes first, then the most linked ones; zooming in makes room for more. */
function namesThatFit(model: GraphModel, pos: Map<string, { x: number; y: number }>, k: number, open: string | null): Set<string> {
  const taken = model.nodes.map((n) => {
    const p = pos.get(n.id)!;
    const r = radius(n) * k;
    return { id: n.id, l: p.x * k - r, r: p.x * k + r, t: p.y * k - r, b: p.y * k + r };
  });
  const fit = new Set<string>();
  const inOrder = [...model.nodes].sort((a, b) => Number(b.id === open) - Number(a.id === open) || b.degree - a.degree);
  for (const n of inOrder) {
    const p = pos.get(n.id)!;
    const half = Math.min(nameOf(n).length, 24) * 3.5;
    const top = p.y * k + radius(n) * k + 2;
    const box = { id: n.id, l: p.x * k - half, r: p.x * k + half, t: top, b: top + 16 };
    if (taken.some((o) => o.id !== n.id && o.l < box.r && box.l < o.r && o.t < box.b && box.t < o.b)) continue;
    fit.add(n.id);
    taken.push(box);
  }
  return fit;
}

export function GraphPage({ entries, edges, activePath, onOpen }: {
  entries: DocumentIndexEntry[];
  edges: Edge[];
  activePath: string | null;
  onOpen: (rel: string) => void;
}): JSX.Element {
  const [scope, setScope] = usePageMemory<"all" | "one">("graph.scope", "all");
  const [query, setQuery] = usePageMemory("graph.query", "");
  const [lonely, setLonely] = usePageMemory("graph.lonely", true);
  const [missing, setMissing] = usePageMemory("graph.missing", false);
  const [files, setFiles] = usePageMemory("graph.files", false);
  const [depth, setDepth] = usePageMemory("graph.depth", 1);
  const [groups, setGroups] = usePageMemory<{ query: string; color: string }[]>("graph.groups", []);
  const [options, setOptions] = useState<DOMRect | null>(null);
  const [hand, setHand] = useState<string | null>(null);
  const [focused, setFocused] = useState(0);
  const drawn = useRef<SVGGElement>(null);
  const asked = useDeferredValue(query);

  const base = useMemo(() => buildGraph(entries, edges, { includeUnresolved: missing, includeAttachments: files }), [entries, edges, missing, files]);
  const filtered = useMemo(() => filterGraph(base, entries, { ...(asked.trim() ? { query: asked } : {}), showOrphans: lonely }), [base, entries, asked, lonely]);
  const model = useMemo(() => {
    if (!filtered.ok) return base;
    if (scope === "all") return filtered.model;
    return activePath ? localSubgraph(filtered.model, activePath, depth) : { nodes: [], links: [] };
  }, [filtered, base, scope, activePath, depth]);
  const colors = useMemo(() => colorGroups(entries, groups), [entries, groups]);
  const pos = useMemo(() => layoutSpread(model), [model]);
  const box = useMemo(() => {
    const at = [...pos.values()];
    if (at.length === 0) return null;
    const x = Math.min(...at.map((p) => p.x));
    const y = Math.min(...at.map((p) => p.y));
    return { x, y, w: Math.max(...at.map((p) => p.x)) - x, h: Math.max(...at.map((p) => p.y)) - y };
  }, [pos]);
  const pan = usePanZoom(box, { maxFit: 1.4, margin: 72 });
  const { view } = pan;

  const names = useMemo(() => namesThatFit(model, pos, view.k, activePath), [model, pos, view.k, activePath]);
  const near = useMemo(() => {
    if (hand === null) return null;
    const s = new Set([hand]);
    for (const l of model.links) {
      if (l.source === hand) s.add(l.target);
      else if (l.target === hand) s.add(l.source);
    }
    return s;
  }, [hand, model]);

  const at = Math.min(focused, Math.max(0, model.nodes.length - 1));
  const onKeyDown = (e: KeyboardEvent): void => {
    const n = model.nodes[at];
    if (e.key === "Enter" && n && isNote(n)) { e.preventDefault(); onOpen(n.id); return; }
    const next = nearestTowards(model.nodes.map((m) => pos.get(m.id)!), at, e.key);
    if (next === null) { if (e.key.startsWith("Arrow")) e.preventDefault(); return; }
    e.preventDefault();
    setFocused(next);
    const p = pos.get(model.nodes[next]!.id)!;
    pan.reveal(p.x, p.y);
    drawn.current?.querySelector<SVGGElement>(`[data-node="${next}"]`)?.focus({ preventScroll: true });
  };

  const noNote = scope === "one" && !activePath;
  const notes = model.nodes.filter(isNote).length;
  return (
    <section className="page page--wide" aria-label="Graph">
      <header className="page-h">
        <h1>Graph</h1>
        <span className="page-note" role="status">{many(notes, "note")}, {many(model.links.length, "link")}</span>
        <div className="page-a">
          <Input type="search" className="graph-filter" aria-label="Filter notes" placeholder="Filter notes…" value={query} invalid={!filtered.ok}
            onChange={(e) => setQuery(e.target.value)} />
          <Segment label="Which notes" value={scope} onChange={setScope} options={[{ id: "all", label: "All notes" }, { id: "one", label: "This note" }]} />
          <IconButton label="What to show" aria-haspopup="dialog" aria-expanded={options !== null} onClick={(e) => setOptions(e.currentTarget.getBoundingClientRect())}><Icon name="sliders" /></IconButton>
        </div>
      </header>
      {options && (
        <Popover anchor={options} label="What to show" placement="bottom-end" onClose={() => setOptions(null)}>
          <div className="graph-options">
            <Checkbox label="Notes without links" checked={lonely} onChange={(e) => setLonely(e.target.checked)} />
            <Checkbox label="Notes that don’t exist yet" checked={missing} onChange={(e) => setMissing(e.target.checked)} />
            <Checkbox label="Pictures and other files" checked={files} onChange={(e) => setFiles(e.target.checked)} />
            {scope === "one" && (
              <label className="graph-depth">Links away <output>{depth}</output>
                <input type="range" min={0} max={MAX_GRAPH_DEPTH} step={1} value={depth} onChange={(e) => setDepth(Number(e.target.value))} />
              </label>
            )}
            <GroupColours groups={groups} onChange={setGroups} />
          </div>
        </Popover>
      )}
      {!filtered.ok && <p className="page-error" role="alert">This filter can’t be read: {filtered.error}</p>}
      <div className="graph-area" ref={pan.ref} onPointerDown={pan.startPan}>
        {model.nodes.length === 0 && (
          <EmptyState className="page-empty" title={noNote ? "No note is open" : "Nothing to show"}
            description={noNote ? "Open a note, then come back to see what it links to." : entries.length === 0 ? "Links between your notes show up here." : "No note matches. Clear the filter, or show notes without links."}
            actions={noNote ? <Button onClick={() => setScope("all")}>Show all notes</Button>
              : entries.length > 0 ? <Button onClick={() => { setQuery(""); setLonely(true); }}>Show every note</Button> : undefined} />
        )}
        <svg role="group" aria-label={`Graph of ${many(notes, "note")}. Arrow keys move between notes, Enter opens one.`} onKeyDown={onKeyDown}>
          <g ref={drawn} transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {model.links.map((l) => {
              const a = pos.get(l.source);
              const b = pos.get(l.target);
              if (!a || !b) return null;
              const mine = hand !== null && (l.source === hand || l.target === hand);
              return <line key={`${l.source}→${l.target}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={mine ? "g-link is-near" : near ? "g-link is-far" : "g-link"} />;
            })}
            {model.nodes.map((n, i) => {
              const p = pos.get(n.id)!;
              const note = isNote(n);
              const r = radius(n);
              const name = nameOf(n);
              const named = names.has(n.id) || near?.has(n.id);
              return (
                <g key={n.id} data-node={i} transform={`translate(${p.x} ${p.y})`} tabIndex={i === at ? 0 : -1} role={note ? "link" : "img"}
                  aria-label={`${name}, ${note ? many(n.degree, "link") : n.attachment ? "a file" : "does not exist yet"}`}
                  className={`g-node${near && !near.has(n.id) ? " is-far" : ""}${note ? "" : " is-ghost"}${n.id === activePath ? " is-open" : ""}`}
                  onMouseEnter={() => setHand(n.id)} onMouseLeave={() => setHand(null)}
                  onFocus={() => { setFocused(i); setHand(n.id); }} onBlur={() => setHand(null)}
                  onPointerDown={(e) => e.stopPropagation()} onClick={() => { if (note) onOpen(n.id); }}>
                  <circle className="g-hit" r={Math.max(r + 4, 12 / view.k)} />
                  <circle className="g-dot" r={r} style={colors.has(n.id) ? { fill: colors.get(n.id) } : undefined} />
                  {named && <text y={r + 14 / view.k} textAnchor="middle" style={{ fontSize: 12 / view.k, strokeWidth: 3 / view.k }}>{name.length > 24 ? `${name.slice(0, 23)}…` : name}</text>}
                </g>
              );
            })}
          </g>
        </svg>
        <ZoomControl zoom={pan.zoom} fit={pan.fit} fitted={pan.fitted} />
      </div>
    </section>
  );
}

/** Colours the notes a search finds, so a project or a tag stands out. */
function GroupColours({ groups, onChange }: { groups: { query: string; color: string }[]; onChange: (g: { query: string; color: string }[]) => void }): JSX.Element {
  const [draft, setDraft] = useState("");
  const add = (): void => {
    const query = draft.trim();
    if (!query) return;
    const free = GROUP_COLORS.find((c) => !groups.some((g) => g.color === c)) ?? GROUP_COLORS[groups.length % GROUP_COLORS.length]!;
    onChange([...groups, { query, color: free }]);
    setDraft("");
  };
  return (
    <fieldset className="graph-groups">
      <legend>Colour notes that match</legend>
      {groups.map((g, i) => (
        <div key={`${g.query}-${i}`} className="graph-group">
          <span className="graph-swatch" style={{ background: g.color }} /><span>{g.query}</span>
          <IconButton size="sm" label={`Remove the colour for ${g.query}`} onClick={() => onChange(groups.filter((_, j) => j !== i))}><Icon name="x" /></IconButton>
        </div>
      ))}
      <div className="graph-add">
        <Input aria-label="Words or tag to colour" placeholder="Words, or tag:project" value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <Button size="sm" disabled={!draft.trim()} onClick={add}>Add</Button>
      </div>
    </fieldset>
  );
}
