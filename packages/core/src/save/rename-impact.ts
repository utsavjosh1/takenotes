import type { MoveItem } from "../explorer/move";
import { linkResolver, type Edge } from "../index/edges";

export type RenameImpact = { links: number; notes: number };

/** How many links point at `oldRel` (or, for a folder, anything inside it), and from how many other notes. */
export function renameImpact(edges: Edge[], oldRel: string, isFolder: boolean): RenameImpact {
  const sources = new Set<string>();
  let links = 0;
  for (const e of edges) {
    if (e.kind === "tag" || e.kind === "task" || e.to === null) continue;
    const hit = isFolder ? e.to.startsWith(`${oldRel}/`) : e.to === oldRel;
    if (!hit) continue;
    const inside = isFolder ? e.from.startsWith(`${oldRel}/`) : e.from === oldRel;
    if (inside) continue;
    links += 1;
    sources.add(e.from);
  }
  return { links, notes: sources.size };
}

/** The plain sentence the rename preview leads with. */
export function renameSummary(impact: RenameImpact, willUpdate: boolean): string {
  if (impact.links === 0) return "No other notes link to it.";
  const l = `${impact.links} link${impact.links === 1 ? "" : "s"}`;
  const n = `${impact.notes} note${impact.notes === 1 ? "" : "s"}`;
  return willUpdate ? `${l} in ${n} will be updated to the new name.` : `${l} in ${n} will stop working. They aren’t updated.`;
}

const withoutEnding = (path: string): string => path.replace(/\.(md|markdown)$/i, "");

/** The links that would stop working if these went to `dest`. Most keep
 * working: a link by name alone finds the note wherever it is, and with
 * `willUpdate` the app rewrites those that spell out the old path. */
export function brokenByMove(edges: readonly Edge[], paths: readonly string[], items: readonly MoveItem[], dest: string, willUpdate: boolean): RenameImpact {
  const movedTo = (path: string): string => {
    const item = items.find((i) => path === i.path || (i.folder && path.startsWith(`${i.path}/`)));
    if (!item) return path;
    const tail = path.slice(item.path.lastIndexOf("/") + 1);
    return dest ? `${dest}/${tail}` : tail;
  };
  const rewritten = (target: string): string => {
    const [path = "", ...rest] = target.split("#");
    const item = items.find((i) => (i.folder ? path.startsWith(`${i.path}/`) : path === i.path || path === withoutEnding(i.path)));
    return item ? [movedTo(path.length < item.path.length ? item.path : path), ...rest].join("#") : target;
  };
  const resolve = linkResolver(paths.map(movedTo));
  const notes = new Set<string>();
  let links = 0;
  for (const e of edges) {
    if (e.kind === "tag" || e.kind === "task" || e.to === null || !e.detail?.target) continue;
    // Details name notes too, and the app never rewrites those.
    const target = willUpdate && e.kind !== "property-ref" ? rewritten(e.detail.target) : e.detail.target;
    if (resolve(target) === movedTo(e.to)) continue;
    links += 1;
    notes.add(e.from);
  }
  return { links, notes: notes.size };
}

/** Said before a move, only when something would break. */
export function moveWarning(broken: RenameImpact): string | null {
  if (broken.links === 0) return null;
  return `${broken.links} link${broken.links === 1 ? "" : "s"} in ${broken.notes} note${broken.notes === 1 ? "" : "s"} will stop working.`;
}
