import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function rendererSource(...parts: string[]): string {
  return readFileSync(join(__dirname, "..", "..", "apps", "desktop", "src", "renderer", ...parts), "utf8");
}

/** The kind of view chosen in the menu must be the kind that is added. */
describe("adding a view to a collection", () => {
  it("offers a list and a table, and passes the choice on", () => {
    const source = rendererSource("components", "collections.tsx");
    expect(source).toContain('{ id: "list", label: "Add a list view"');
    expect(source).toContain('{ id: "table", label: "Add a table view"');
    expect(source).toContain('if (id === "list" || id === "table") setNaming(id);');
    expect(source).toContain("collections.addView(active.file, { name, kind })");
  });
});
