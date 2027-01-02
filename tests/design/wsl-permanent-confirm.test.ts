import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function rendererSource(...parts: string[]): string {
  return readFileSync(join(__dirname, "..", "..", "apps", "desktop", "src", "renderer", ...parts), "utf8");
}

/**
 * A delete that can't be undone always asks, and says so. A note or a
 * folder in a local workspace goes to the system trash. For a note asking is a
 * setting.
 */
describe("deletes that can't be undone always ask first", () => {
  const tree = rendererSource("hooks", "use-file-tree.ts");

  it("a note in a Linux folder asks whatever the setting says", () => {
    expect(tree).toContain("WSL trash is permanent: always confirm.");
    expect(tree).toMatch(/if \(wsl\) \{\s*if \(!await ask\(\{\s*title: "Delete this note for good\?"[^}]*destructive: true/);
  });

  it("a folder in a Linux folder always asks, and says it is gone", () => {
    expect(tree).toMatch(/let erased = isWslKind\(ws\.type\);\s*if \(erased\) \{\s*if \(!await askForGood\(/);
    expect(tree).toContain("if (inside === 0 && !await askForGood(");
  });

  it("a local folder goes to the bin, asks unless it is empty, and is never erased without a second yes", () => {
    const local = tree.slice(tree.indexOf("A folder takes everything in it along"), tree.indexOf("docs.removeEntryDocs(ws.workspaceId, entry.relativePath);"));
    expect(local).toContain("if ((!empty || confirmTrash) && !await ask({");
    expect(local).toContain("bridge.file.trash(ws.workspaceId, entry.relativePath)");
    expect(local.indexOf("askForGood(")).toBeGreaterThan(-1);
    expect(local.indexOf("askForGood(")).toBeLessThan(local.indexOf("bridge.directory.delete("));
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
