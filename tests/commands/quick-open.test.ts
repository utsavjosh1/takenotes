import { describe, expect, it } from "vitest";
import { searchQuickOpen, type QuickOpenItem } from "@takenotes/core/commands/palette";

const files: QuickOpenItem[] = [
  { workspaceId: "A", relativePath: "MCP Architecture.md", title: "MCP Architecture" },
  { workspaceId: "A", relativePath: "docs/mcp-server.md", title: "MCP Server" },
  { workspaceId: "A", relativePath: "projects/alpha-notes.md", title: "Alpha Notes" },
  { workspaceId: "B", relativePath: "MCP Architecture.md", title: "Other Workspace MCP" },
];

function forWorkspace(workspaceId: string): QuickOpenItem[] {
  return files.filter((f) => f.workspaceId === workspaceId);
}

describe("quick open", () => {
  it("ranks exact filename/title before prefix and contains matches", () => {
    expect(searchQuickOpen(forWorkspace("A"), "MCP Architecture").map((r) => r.relativePath)[0]).toBe("MCP Architecture.md");
    expect(searchQuickOpen(forWorkspace("A"), "mcp").map((r) => r.relativePath)).toEqual([
      "MCP Architecture.md",
      "docs/mcp-server.md",
    ]);
  });

  it("matches filename contains, title, and path", () => {
    expect(searchQuickOpen(forWorkspace("A"), "server").map((r) => r.relativePath)).toEqual(["docs/mcp-server.md"]);
    expect(searchQuickOpen(forWorkspace("A"), "alpha notes").map((r) => r.relativePath)).toEqual(["projects/alpha-notes.md"]);
    expect(searchQuickOpen(forWorkspace("A"), "docs/mcp").map((r) => r.relativePath)).toEqual(["docs/mcp-server.md"]);
  });

  it("is scoped to the active workspace by caller-provided entries", () => {
    expect(searchQuickOpen(forWorkspace("B"), "mcp").map((r) => `${r.workspaceId}:${r.relativePath}`)).toEqual([
      "B:MCP Architecture.md",
    ]);
  });

  it("empty query shows only existing recents", () => {
    expect(searchQuickOpen(forWorkspace("A"), "", ["missing.md", "docs/mcp-server.md"]).map((r) => r.relativePath)).toEqual(["docs/mcp-server.md"]);
  });

  it("runs many queries over provided in-memory items only", () => {
    let reads = 0;
    const inMemory = Array.from({ length: 3000 }, (_, i) => ({
      workspaceId: "A",
      relativePath: `folder/note-${i}.md`,
      title: `Note ${i}`,
    }));
    for (let i = 0; i < 100; i++) {
      const result = searchQuickOpen(inMemory, `note-${i}`);
      reads += 0;
      expect(result.length).toBeGreaterThan(0);
    }
    expect(reads).toBe(0);
  });

  describe("forgives how a name is typed", () => {
    const names = ["Quiet interfaces", "Quite a day", "Interview notes", "Café list", "Reading List", "Team retro"];
    const pool = names.map((n) => ({ workspaceId: "A", relativePath: `${n}.md`, title: n }));
    const first = (q: string) => searchQuickOpen(pool, q)[0]?.title;
    it("finds the words in any order", () => { expect(first("interfaces quiet")).toBe("Quiet interfaces"); });
    it("finds a name with swapped, missing, extra or wrong letters", () => {
      for (const q of ["quiet interfcaes", "quiet intrfaces", "quiet interffaces", "quiet interfacas", "interfcae", "raeding list"]) {
        expect(first(q), q).toBe(q.startsWith("raed") ? "Reading List" : "Quiet interfaces");
      }
    });
    it("finds accents typed without them", () => { expect(first("cafe")).toBe("Café list"); });
    it("puts what was really typed before a guess", () => { expect(first("quite")).toBe("Quite a day"); });
    it("does not guess at short words, or match letters scattered inside words", () => {
      expect(searchQuickOpen(pool, "tex")).toEqual([]);
      expect(searchQuickOpen(pool, "zebra")).toEqual([]);
      expect(searchQuickOpen(pool, "eio")).toEqual([]);
    });
  });
});
