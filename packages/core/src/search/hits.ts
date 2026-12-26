/** Multi-hit search for the Search panel: every matching line per note, with context and match case. */
import { bodyLinePreview, type DocumentIndexEntry } from "../index/document.js";
import {
  collectPositiveTerms, hasPositiveTaskSelector, parseSearchQuery,
  type SearchParseError, type SearchQuery,
} from "./query.js";
import { matchesContentEntry } from "./search.js";

export type SearchHit = {
  /** 1-based line in the file. */
  line: number;
  text: string;
  before: string[];
  after: string[];
};
export type NoteHits = { relativePath: string; title: string; hits: SearchHit[]; total: number };

export const NOTES_PER_PAGE = 30;
/** Matching lines shown under a note until the person asks for the rest. */
export const HITS_PER_NOTE = 3;

/** Filters offered as buttons, in the order shown. `insert` is what they add to the search. */
export const SEARCH_FILTERS = [
  { label: "In a file", insert: "file:" },
  { label: "In a folder", insert: "path:" },
  { label: "Tag", insert: "tag:" },
  { label: "Detail", insert: "[status:active]" },
  { label: "Open tasks", insert: "task:open" },
  { label: "Done tasks", insert: "task:done" },
] as const;

/** A note line as it reads, without the marks that format it. */
export function plainLine(text: string): string {
  return text.trim()
    .replace(/^(?:>\s*)+/, "")
    .replace(/^#{1,6}\s+/, "")
    .replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX/-]\]\s+)?/, "")
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target: string, alias?: string) => alias ?? target)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|==)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/`([^`]+)`/g, "$1");
}

/** How far into a line a match may sit before the start of the line is cut. A sidebar row shows about 30 letters. */
const SNIPPET_LEAD = 20;

/** A result line: plain words, starting near the first match. Falls back to the text as written when the match is in the marks. */
export function matchSnippet(text: string, match: RegExp | null): string {
  if (!match) return plainLine(text);
  const find = new RegExp(match.source, match.flags.replace("g", ""));
  const plain = plainLine(text);
  const line = find.test(plain) ? plain : text.trim();
  const at = line.search(find);
  if (at <= SNIPPET_LEAD) return line;
  const cut = line.indexOf(" ", at - 16) + 1;
  return cut > 0 && cut <= at ? `…${line.slice(cut)}` : `…${line.slice(at - 10)}`;
}

/** Plain-words problem for a bad query. */
export function plainSearchError(err: SearchParseError): string {
  if (/unsupported search operator/.test(err.message)) {
    return `Unknown filter '${err.operator.split(":")[0]}:'. Try file:, path:, tag: or task:.`;
  }
  if (/"line:"/.test(err.message)) return "line: needs a number, like line:12.";
  if (/"is:"/.test(err.message)) return "is: only works as is:task.";
  return "That search can’t be read. Check the quotes and brackets.";
}

/** Words and phrases typed by the person, with their original case (operators, negations and brackets dropped). */
export function plainTerms(raw: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    if (m[1] !== undefined) { if (m[1] && raw[m.index - 1] !== "-") out.push(m[1]); continue; }
    const tok = m[2]!;
    if (tok.startsWith("-") || tok.includes(":") || /^[()[\]]/.test(tok) || tok === "OR" || tok === "AND") continue;
    out.push(tok);
  }
  return out;
}

/** The note body as numbered file lines (the index keeps title, aliases, headings and tags in front of it). */
export function bodyLines(entry: DocumentIndexEntry): Array<{ line: number; text: string }> {
  const head = entry.title === undefined ? [] : [entry.title];
  const prefix = [...head, ...entry.aliases, ...entry.headings.map((h) => h.text), ...entry.tags].join("\n");
  const prefixLines = prefix.split("\n").length;
  return entry.searchableText.split("\n").slice(prefixLines).map((text, k) => ({ line: entry.bodyStartLine + k, text }));
}

export type HitOptions = { matchCase: boolean; context: number; isCancelled?: () => boolean };

const yieldToUi = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Terms to highlight in a result line. */
export function highlightTerms(q: SearchQuery, raw: string, matchCase: boolean): { texts: string[]; regexes: RegExp[] } {
  const { texts, regexes } = collectPositiveTerms(q);
  return { texts: matchCase ? plainTerms(raw) : texts, regexes };
}

/** Matching notes with all their matching lines. Works in small slices and yields between them, so typing never waits on a search. */
export async function searchNotes(entries: readonly DocumentIndexEntry[], raw: string, opts: HitOptions): Promise<{ notes: NoteHits[]; error: string | null; cancelled: boolean }> {
  const parsed = parseSearchQuery(raw.trim());
  if (!parsed.ok) return { notes: [], error: plainSearchError(parsed.error), cancelled: false };
  const q = parsed.query;
  const { texts, regexes } = collectPositiveTerms(q);
  const caseTerms = opts.matchCase ? plainTerms(raw) : [];
  const taskLines = hasPositiveTaskSelector(q);
  const lineMatches = (line: string): boolean => {
    if (opts.matchCase && caseTerms.length > 0) return caseTerms.some((t) => line.includes(t));
    const low = line.toLowerCase();
    return texts.some((t) => low.includes(t)) || regexes.some((r) => r.test(line));
  };
  const notes: NoteHits[] = [];
  const rank = new Map<NoteHits, { named: boolean; changed: number }>();
  for (let i = 0; i < entries.length; i++) {
    if (i % 100 === 99) {
      await yieldToUi();
      if (opts.isCancelled?.()) return { notes, error: null, cancelled: true };
    }
    const entry = entries[i]!;
    if (!matchesContentEntry(entry, q)) continue;
    const lines = bodyLines(entry);
    const byLine = new Map(lines.map((l, k) => [l.line, k] as const));
    let hits: SearchHit[] = [];
    if (texts.length > 0 || regexes.length > 0) {
      hits = lines.filter((l) => l.text.trim() !== "" && lineMatches(l.text)).map((l) => ({ line: l.line, text: l.text, before: [], after: [] }));
      // A case-sensitive search only keeps notes that really contain the exact text.
      if (opts.matchCase && caseTerms.length > 0 && hits.length === 0) continue;
    } else if (taskLines) {
      hits = entry.tasks.map((t) => ({ line: t.line, text: bodyLinePreview(entry, t.line, 200) ?? t.description, before: [], after: [] }));
    }
    // The name on the file, as in the file list, the tabs and everywhere else.
    const title = entry.relativePath.replace(/^.*\//, "").replace(/\.md$/i, "");
    // The result already shows the note's name, so its heading is not a line of its own.
    hits = hits.filter((h) => !/^#\s/.test(h.text) || plainLine(h.text) !== title);
    if (opts.context > 0) {
      for (const h of hits) {
        const k = byLine.get(h.line);
        if (k === undefined) continue;
        h.before = lines.slice(Math.max(0, k - opts.context), k).map((l) => l.text);
        h.after = lines.slice(k + 1, k + 1 + opts.context).map((l) => l.text);
      }
    }
    const note: NoteHits = { relativePath: entry.relativePath, title, hits, total: hits.length };
    const name = `${title}\n${entry.title ?? ""}`.toLowerCase();
    rank.set(note, { named: texts.length > 0 && texts.every((t) => name.includes(t)), changed: entry.revision.mtimeMs });
    notes.push(note);
  }
  // Notes named like the search come first, then the ones changed last.
  notes.sort((a, b) => {
    const x = rank.get(a)!, y = rank.get(b)!;
    return Number(y.named) - Number(x.named) || y.changed - x.changed || a.relativePath.localeCompare(b.relativePath);
  });
  return { notes, error: null, cancelled: false };
}
