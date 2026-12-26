import type { DocumentIndexEntry } from "./document";

/** Typed relation graph over the parse-once index (Step 3 edge table).
 *
 * One `buildEdges` call over a workspace's entries feeds every graph
 * consumer (backlinks, unlinked mentions, graph view, Collections) — there
 * is intentionally one resolution rule, not one per feature. Derived,
 * rebuildable, discardable like the index itself (ADR-0008): dropping the
 * edges loses no knowledge. Pure, total, host-independent: identical
 * entries build identical edges anywhere.
 *
 * Resolution rules (single rule — `resolveWikilinkTarget` in
 * `workspace-flows.ts` delegates here over indexed paths):
 * - Candidates are indexed note paths only (`.md`/`.markdown`/`.txt`).
 * - Alias (`|…`), heading (`#…`) and block (`#^…`) fragments never affect
 *   resolution; they ride along in `detail`.
 * - Bare names: exact-case match wins when unique, else a case-folded
 *   match wins when unique, else unresolved. Duplicate bare names
 *   (two `Note.md`) are ambiguous → unresolved, never guessed.
 * - Path-qualified targets match by suffix (`Projects/Note` =
 *   `Projects/Note.md`), uniquely or not at all. Extension is optional.
 * - Links to nonexistent notes are valid edges with `to: null`.
 *
 * Other kinds:
 * - `property-ref`: a string (or list-of-string) frontmatter value that
 *   resolves to an indexed note. Only resolved values emit edges —
 *   titles and dates that match nothing stay silent. Duplicates within
 *   one property dedupe case-insensitively.
 * - `tag`: one edge per merged entry tag (frontmatter + inline,
 *   normalized). `to` is the normalized tag name; `kind` distinguishes
 *   it from note paths.
 * - `task`: one edge per indexed task. `to` is a stable node id —
 *   `path#^anchor` when the task carries an existing `^anchor`, else
 *   `path#L<line>`. Indexing never assigns anchors (ADR-0010).
 *
 * Same-file `[[#heading]]` links never reach here: the parser drops
 * empty targets. Output is sorted (from, kind, to, line) so two builds
 * over the same entries are byte-identical.
 */

export type EdgeKind = "link" | "embed" | "property-ref" | "tag" | "task";

export type EdgeDetail = {
  /** Raw target text for link/embed/property-ref edges. */
  target?: string;
  alias?: string;
  heading?: string;
  blockAnchor?: string;
  /** 1-based file line (link/embed/task). Frontmatter-derived edges have none. */
  line?: number;
  /** Frontmatter key for property-ref edges. */
  prop?: string;
  /** Normalized tag for tag edges. */
  tag?: string;
  description?: string;
  completed?: boolean;
  anchor?: string;
};

export type Edge = {
  /** Source note (`workspaceId` is implicit: edges never cross workspaces). */
  from: string;
  /** Target note path, tag name, or task node id. `null` = unresolved link. */
  to: string | null;
  kind: EdgeKind;
  detail?: EdgeDetail;
};

const NOTE_EXT = /\.(md|markdown|txt)$/i;

/** Marks a name or path that more than one note answers to. */
const AMBIGUOUS = Symbol("ambiguous");
type Found = string | typeof AMBIGUOUS;

/** Prepares one set of note paths so that many links can be resolved against
 * it. The rule is applied to lookups made once, because comparing every link
 * with every path froze large workspaces on each save. */
export function linkResolver(candidates: string[]): (target: string) => string | null {
  const exact = new Map<string, Found>();
  const folded = new Map<string, Found>();
  const paths = new Map<string, Found>();
  const add = (map: Map<string, Found>, key: string, path: string): void => {
    map.set(key, map.has(key) ? AMBIGUOUS : path);
  };
  for (const path of candidates) {
    if (!NOTE_EXT.test(path)) continue;
    const name = path.split("/").pop()!.replace(NOTE_EXT, "");
    add(exact, name, path);
    add(folded, name.toLowerCase(), path);
    // The whole path, and what is left after each folder.
    const lower = path.toLowerCase();
    for (let at = 0; ; ) {
      const key = lower.slice(at);
      if (paths.get(key) !== path) add(paths, key, path);
      const slash = lower.indexOf("/", at);
      if (slash < 0) break;
      at = slash + 1;
    }
  }
  const only = (found: Found | undefined): string | null => (typeof found === "string" ? found : null);
  return (target) => {
    const raw = target.split("#")[0] ?? "";
    const base = raw.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
    if (!base) return null;
    if (!base.includes("/")) {
      const name = base.replace(NOTE_EXT, "");
      return only(exact.get(name)) ?? only(folded.get(name.toLowerCase()));
    }
    return only(paths.get((NOTE_EXT.test(base) ? base : `${base}.md`).toLowerCase()));
  };
}

/** Resolve one raw link target against indexed note paths. Single rule —
 * ambiguous (duplicate bare names) or missing targets yield `null`.
 * For many targets, make one `linkResolver` and reuse it. */
export function resolveLinkTarget(target: string, candidates: string[]): string | null {
  return linkResolver(candidates)(target);
}

const KIND_RANK: Record<EdgeKind, number> = { link: 0, embed: 1, "property-ref": 2, tag: 3, task: 4 };

/** Build the typed edge table for one workspace's entries. */
export function buildEdges(entries: DocumentIndexEntry[]): Edge[] {
  const sorted = entries.slice().sort((a, b) => (a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0));
  const resolve = linkResolver(sorted.map((e) => e.relativePath));
  const edges: Edge[] = [];
  for (const e of sorted) {
    for (const l of e.links) {
      edges.push({
        from: e.relativePath,
        to: resolve(l.target),
        kind: l.embed ? "embed" : "link",
        detail: {
          target: l.target,
          ...(l.alias === undefined ? {} : { alias: l.alias }),
          ...(l.heading === undefined ? {} : { heading: l.heading }),
          ...(l.blockAnchor === undefined ? {} : { blockAnchor: l.blockAnchor }),
          line: l.line,
        },
      });
    }
    for (const prop of Object.keys(e.frontmatter).sort()) {
      const raw = e.frontmatter[prop];
      const values = typeof raw === "string" ? [raw] : Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
      const seen = new Set<string>();
      for (const value of values) {
        const trimmed = value.trim();
        const folded = trimmed.toLowerCase();
        if (!trimmed || seen.has(folded)) continue;
        seen.add(folded);
        const to = resolve(trimmed);
        if (to) edges.push({ from: e.relativePath, to, kind: "property-ref", detail: { prop, target: trimmed } });
      }
    }
    for (const t of e.tags) {
      edges.push({ from: e.relativePath, to: t, kind: "tag", detail: { tag: t } });
    }
    for (const t of e.tasks) {
      edges.push({
        from: e.relativePath,
        to: t.anchor ? `${e.relativePath}#^${t.anchor}` : `${e.relativePath}#L${t.line}`,
        kind: "task",
        detail: {
          description: t.description,
          completed: t.completed,
          line: t.line,
          ...(t.anchor === undefined ? {} : { anchor: t.anchor }),
        },
      });
    }
  }
  edges.sort((a, b) => {
    if (a.from !== b.from) return a.from < b.from ? -1 : 1;
    if (a.kind !== b.kind) return KIND_RANK[a.kind] - KIND_RANK[b.kind];
    const at = a.to ?? "￿";
    const bt = b.to ?? "￿";
    if (at !== bt) return at < bt ? -1 : 1;
    return (a.detail?.line ?? 0) - (b.detail?.line ?? 0);
  });
  return edges;
}
