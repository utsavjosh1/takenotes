import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function rendererSource(...parts: string[]): string {
  return readFileSync(join(__dirname, "..", "..", "apps", "desktop", "src", "renderer", ...parts), "utf8");
}

/**
 * A delete that can't be undone always asks, and says so. A note in a local
 * workspace goes to the system trash, so that one stays a setting.
 */
describe("deletes that can't be undone always ask first", () => {
  const tree = rendererSource("hooks", "use-file-tree.ts");

  it("a note in a Linux folder asks whatever the setting says", () => {
    expect(tree).toContain("WSL trash is permanent: always confirm.");
    expect(tree).toMatch(/if \(wsl\) \{\s*if \(!await ask\(\{\s*title: "Delete this note for good\?"[^}]*destructive: true/);
  });

  it("a folder with something in it asks on every system, and never promises the trash", () => {
    // Folders are removed from the disk, not moved to the trash.
    expect(tree).toContain("if (named || confirmTrash || isWslKind(ws.type)) {");
    expect(tree).toContain("It does not go to the ${trashName(platform.platform)}, so you can’t undo this.");
    expect(tree).toContain("if (!named && !await askToDelete(");
  });

  it("a local note asks only when the setting is on", () => {
    expect(tree).toMatch(/\} else if \(confirmTrash && !await ask\(/);
  });

  it("no question uses the system's own box", () => {
    for (const file of ["use-file-tree.ts", "use-task-writes.ts", "use-documents.ts", "use-collections.ts", "use-commands.ts"]) {
      expect(rendererSource("hooks", file), file).not.toContain("window.confirm");
    }
  });
});
