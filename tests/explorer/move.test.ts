import { describe, expect, it } from "vitest";
import { moveClash, moveTargets } from "@takenotes/core/explorer/move";
import { buildEdges } from "@takenotes/core/index/edges";
import { parseDocument } from "@takenotes/core/index/document";
import { brokenByMove, moveWarning } from "@takenotes/core/save/rename-impact";

const folders = ["Work", "Work/Plans", "Work 10", "Work 2", "Archive"];

describe("where something can be moved to", () => {
  it("lists every other folder by name, the top folder first", () => {
    expect(moveTargets(folders, [{ path: "Archive/a.md", folder: false }])).toEqual(["", "Work", "Work 2", "Work 10", "Work/Plans"]);
  });
  it("leaves out the folder it is in, also the top folder", () => {
    expect(moveTargets(folders, [{ path: "a.md", folder: false }])).not.toContain("");
    expect(moveTargets(folders, [{ path: "Work/a.md", folder: false }])).not.toContain("Work");
  });
  it("never offers a folder itself or a folder inside it", () => {
    expect(moveTargets(folders, [{ path: "Work", folder: true }])).toEqual(["Archive", "Work 2", "Work 10"]);
  });
  it("offers every folder when the notes come from different ones", () => {
    expect(moveTargets(["A", "B"], [{ path: "A/x.md", folder: false }, { path: "B/y.md", folder: false }])).toEqual(["", "A", "B"]);
  });
});

describe("names that are taken", () => {
  it("finds a note or a folder of that name, whatever the capitals", () => {
    expect(moveClash("Work", [{ path: "Plan.md", folder: false }], ["work/plan.md"])).toBe("Plan.md");
    expect(moveClash("", [{ path: "Work/Plans", folder: true }], ["Plans"])).toBe("Work/Plans");
    expect(moveClash("Work", [{ path: "Plan.md", folder: false }], ["Plan.md", "Work/Plan 2.md"])).toBeNull();
  });
  it("sees two of the same name going to one place", () => {
    expect(moveClash("C", [{ path: "A/x.md", folder: false }, { path: "B/x.md", folder: false }], [])).toBe("B/x.md");
  });
  it("skips what is there already", () => {
    expect(moveClash("A", [{ path: "A/x.md", folder: false }, { path: "B/y.md", folder: false }], ["A/x.md"])).toBeNull();
  });
});

describe("links that a move would break", () => {
  const notes: Record<string, string> = {
    "Home.md": "[[Plan]] and [[Work/Plan]] and [[Work/Plan#Goals|the goals]]",
    "Log.md": "---\nfor: Work/Plan\n---\n[[Log 2]]",
    "Log 2.md": "",
    "Work/Plan.md": "[[Home]]",
  };
  const paths = Object.keys(notes);
  const edges = buildEdges(paths.map((relativePath) => parseDocument("w", relativePath, notes[relativePath]!, { hash: relativePath, size: 1, mtimeMs: 1 })));
  const plan = [{ path: "Work/Plan.md", folder: false }];

  it("counts only links that spell out the old path when links are not updated", () => {
    expect(brokenByMove(edges, paths, plan, "Archive", false)).toEqual({ links: 3, notes: 2 });
  });
  it("counts what the app can't rewrite when links are updated", () => {
    expect(brokenByMove(edges, paths, plan, "Archive", true)).toEqual({ links: 1, notes: 1 });
  });
  it("follows a folder and everything in it", () => {
    const work = [{ path: "Work", folder: true }];
    expect(brokenByMove(edges, paths, work, "Archive", true)).toEqual({ links: 0, notes: 0 });
    // "Work/Plan" still ends the new path, so nothing breaks either way.
    expect(brokenByMove(edges, paths, work, "Archive", false)).toEqual({ links: 0, notes: 0 });
  });
  it("is quiet when nothing breaks", () => {
    expect(brokenByMove(edges, paths, [{ path: "Log 2.md", folder: false }], "Work", false)).toEqual({ links: 0, notes: 0 });
    expect(moveWarning({ links: 0, notes: 0 })).toBeNull();
    expect(moveWarning({ links: 1, notes: 1 })).toBe("1 link in 1 note will stop working.");
  });
});
