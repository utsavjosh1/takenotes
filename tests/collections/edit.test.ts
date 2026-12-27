import { describe, expect, it } from "vitest";
import { editCollectionText, emptyCollectionDoc, freeCollectionFile, parseCollectionDoc, serializeCollectionDoc } from "@takenotes/core/collections/store";

describe("changing a collection's name and search", () => {
  it("changes those two and leaves the rest of the file as it was", () => {
    const file = `# made by hand
version: 1
name: Projects # shown on the left
query: "tag:project"
views:
  - {name: Table, kind: table, columns: [status]}
  - {name: Board, kind: board} # a newer version knows this one
extra: kept
`;
    const next = editCollectionText(file, { name: " Work ", query: ' path:Work "to do" ' })!;
    expect(parseCollectionDoc(next, "x").doc).toMatchObject({ name: "Work", query: 'path:Work "to do"' });
    for (const kept of ["# made by hand", "# shown on the left", "kind: board", "# a newer version knows this one", "columns:", "extra: kept"]) expect(next).toContain(kept);
  });

  it("changes nothing when the same is saved again", () => {
    const file = serializeCollectionDoc(emptyCollectionDoc("Notes", "[status:active] -tag:old"));
    expect(editCollectionText(file, { name: "Notes", query: "[status:active] -tag:old" })).toBe(file);
  });

  it("adds a search to a file that has none", () => {
    expect(parseCollectionDoc(editCollectionText("name: A\n", { name: "A", query: "#x: 'y'" })!, "A").doc.query).toBe("#x: 'y'");
    expect(parseCollectionDoc(editCollectionText("", { name: "A", query: "b" })!, "A").doc).toMatchObject({ name: "A", query: "b" });
  });

  it("never touches a file it can't understand", () => {
    for (const bad of ["{{{{", "- a\n- b\n", "just words", 'name: "open\n']) expect(editCollectionText(bad, { name: "A", query: "b" }), bad).toBeNull();
  });
});

describe("the file of a new collection", () => {
  it("steps aside for one that is there, whatever the capitals", () => {
    expect(freeCollectionFile("Work", [])).toBe(".takenotes/collections/Work.yaml");
    expect(freeCollectionFile("Work", [".takenotes/collections/work.yaml", ".takenotes/collections/Work 2.yaml"])).toBe(".takenotes/collections/Work 3.yaml");
    expect(freeCollectionFile("a/b", [])).toBeNull();
  });
});
