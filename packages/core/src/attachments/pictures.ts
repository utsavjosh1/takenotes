import { classifyAttachment } from "./import";

/** Pictures in a note: which ones a line links to, and which file each one is.
 *
 * Pure and host-independent. Nothing here reads a file, and nothing here may
 * point outside the workspace: an address either becomes the path of a file
 * the workspace already lists, or a reason why the picture isn't shown.
 */

export type EmbedRef = {
  /** Offsets in the line. */
  from: number;
  to: number;
  /** The address as it is written, without the display part. */
  target: string;
  /** `![[target]]` or `![alt](target)`. They are looked up differently. */
  form: "wiki" | "markdown";
  /** Words that stand in for the picture ("" when there are none). */
  alt: string;
};

/** `![[target]]`, `![[target#height=9|100x145]]`. */
const WIKI = /!\[\[([^\]\n|]+)(?:\|([^\]\n]*))?\]\]/g;
/** `![alt](target "title")`, `![alt](<a b.png>)`, `![alt](shot(1).png)`. */
const MARKDOWN = /!\[([^\]\n]*)\]\(\s*(?:<([^>\n]+)>|((?:[^\s()]|\([^\s()]*\))+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g;
/** The `|` part when it is a size and not words. */
const SIZE = /^\s*\d+(?:x\d+)?\s*$/;

/** Everything one line shows with `!`, in order. */
export function embedsOnLine(line: string): EmbedRef[] {
  if (!line.includes("![")) return [];
  const out: EmbedRef[] = [];
  for (const m of line.matchAll(WIKI)) {
    const target = m[1]!.trim();
    const words = m[2]?.trim() ?? "";
    if (target) out.push({ from: m.index, to: m.index + m[0].length, target, form: "wiki", alt: SIZE.test(words) ? "" : words });
  }
  for (const m of line.matchAll(MARKDOWN)) {
    const target = (m[2] ?? m[3] ?? "").trim();
    if (target) out.push({ from: m.index, to: m.index + m[0].length, target, form: "markdown", alt: m[1]!.trim() });
  }
  return out.sort((a, b) => a.from - b.from);
}

export type PictureFile = { relativePath: string; size: number; mtimeMs: number };

export type FoundPicture =
  | { file: PictureFile }
  /** `web`: takenotes never loads from the web. `several`: the name alone fits more than one file. */
  | { problem: "web" | "missing" | "several" };

/** `https:`, `data:`, `file:`, `C:`, and `//server`. */
const ELSEWHERE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|\\\\)/i;
const WEB = /^(?:https?:)?\/\//i;

function folderOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}

/** `folder` + `path` with `.` and `..` worked out. Null when it leaves the workspace. */
function join(folder: string, path: string): string | null {
  const out = folder ? folder.split("/") : [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") out.push(part);
    else if (out.pop() === undefined) return null;
  }
  return out.join("/");
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Looks pictures up among the files of one workspace. Build it once per list
 * of files, then ask it for every picture. Capitals don't matter. */
export function pictureFinder(files: readonly PictureFile[]): (ref: Pick<EmbedRef, "target" | "form">, notePath: string) => FoundPicture {
  const byPath = new Map<string, PictureFile>();
  const byName = new Map<string, PictureFile[]>();
  for (const file of files) {
    if (classifyAttachment(file.relativePath) !== "image") continue;
    const path = file.relativePath.toLowerCase();
    byPath.set(path, file);
    const name = path.slice(path.lastIndexOf("/") + 1);
    byName.set(name, [...(byName.get(name) ?? []), file]);
  }
  const at = (path: string | null): PictureFile | undefined => (path ? byPath.get(path.toLowerCase()) : undefined);

  return ({ target, form }, notePath) => {
    if (ELSEWHERE.test(target)) return { problem: WEB.test(target) ? "web" : "missing" };
    const folder = folderOf(notePath);
    const address = target.replace(/\\/g, "/");
    // A `#` or `?` may be part of the file's name, so the whole address goes first.
    const bare = address.replace(/[?#].*$/, "");
    for (const path of new Set([address, decoded(address), bare, decoded(bare)])) {
      const near = path.startsWith("/") ? null : join(folder, path);
      const top = /^\.\.?\//.test(path) ? null : join("", path);
      // `[[a/b.png]]` counts from the top of the workspace, `(a/b.png)` from the note.
      const file = form === "wiki" && path.includes("/") ? at(top) ?? at(near) : at(near) ?? at(top);
      if (file) return { file };
      if (path.includes("/")) continue;
      const same = byName.get(path.toLowerCase()) ?? [];
      const below = same.filter((f) => folder !== "" && f.relativePath.toLowerCase().startsWith(`${folder.toLowerCase()}/`));
      const fits = below.length > 0 ? below : same;
      if (fits.length === 1) return { file: fits[0]! };
      if (fits.length > 1) return { problem: "several" };
    }
    return { problem: "missing" };
  };
}
