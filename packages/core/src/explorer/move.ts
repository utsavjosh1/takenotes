/** What is being moved: its path from the top folder, and whether it is a folder. */
export type MoveItem = { path: string; folder: boolean };

const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** The folders these can go to, "" being the top folder. Leaves out the folder
 * they are all in already, and a folder that is being moved with what is in it. */
export function moveTargets(folders: readonly string[], items: readonly MoveItem[]): string[] {
  const inside = (dir: string): boolean => items.some((i) => i.folder && (dir === i.path || dir.startsWith(`${i.path}/`)));
  const first = parentOf(items[0]?.path ?? "");
  const home = items.every((i) => parentOf(i.path) === first) ? first : null;
  const byPath = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  return ["", ...[...new Set(folders)].filter((d) => d !== "").sort(byPath)].filter((d) => d !== home && !inside(d));
}

/** The first of these whose name is taken in `dest`, or null. Capitals don't count: Windows and macOS see one name. */
export function moveClash(dest: string, items: readonly MoveItem[], paths: Iterable<string>): string | null {
  const going = new Map<string, string>();
  for (const { path } of items) {
    if (parentOf(path) === dest) continue;
    const to = (dest ? `${dest}/${nameOf(path)}` : nameOf(path)).toLowerCase();
    // Two of them share a name, so only one can go there.
    if (going.has(to)) return path;
    going.set(to, path);
  }
  for (const p of paths) {
    const hit = going.get(p.toLowerCase());
    if (hit !== undefined) return hit;
  }
  return null;
}
