import { describe, expect, it } from "vitest";
import { WorkspaceIndex } from "@takenotes/core/index/store";

/** P1-07 scale evidence: a few thousand files parse once into memory;
 * P1-08 queries then read memory, never disk. Bound is deliberately loose
 * (50x measured) — it guards against accidental quadratic blowups, not
 * for benchmarking CI machines. */
describe("index scale", () => {
  it("2000 rich files rebuild well within budget", () => {
    const idx = new WorkspaceIndex();
    const inputs = Array.from({ length: 2000 }, (_, i) => ({
      workspaceId: "ws",
      relativePath: `n${i}.md`,
      content: `---\ntitle: Note ${i}\ntags: [t${i % 50}, group/sub]\ndue: 2026-09-25\n---\n# Heading ${i}\n## Sub #tag${i % 10}\nText with [[Link${i % 100}|alias]] and [[Other#Head]].\n- [ ] Task ${i} @due(2026-09-25) @priority(high)\n- [x] Done ^a-${i}\n`,
      revision: { hash: `h${i}`, size: 300, mtimeMs: 1 },
    }));
    const t0 = performance.now();
    idx.rebuild("ws", inputs);
    const dt = performance.now() - t0;
    expect(idx.list("ws")).toHaveLength(2000);
    expect(dt).toBeLessThan(10_000);
  });

  it("links are worked out again after one save without a pause anyone would notice", () => {
    const idx = new WorkspaceIndex();
    const note = (i: number) => ({
      workspaceId: "ws",
      relativePath: `Work/Area ${i % 40}/Note ${i}.md`,
      content: `See [[Note ${(i + 1) % 4000}]], [[Area ${(i + 2) % 40}/Note ${(i + 2) % 4000}]] and [[Nothing here ${i}]].\n`,
      revision: { hash: `h${i}`, size: 100, mtimeMs: 1 },
    });
    idx.rebuild("ws", Array.from({ length: 4000 }, (_, i) => note(i)));
    const saved = note(7);
    idx.upsert("ws", saved.relativePath, `${saved.content}More.`, { hash: "new", size: 105, mtimeMs: 2 });
    const t0 = performance.now();
    const edges = idx.edges("ws");
    // Comparing every link with every path took more than ten times this.
    expect(performance.now() - t0).toBeLessThan(1_000);
    expect(edges.filter((e) => e.to !== null)).toHaveLength(8000);
    expect(edges.filter((e) => e.to === null)).toHaveLength(4000);
  });
});
