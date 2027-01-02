import { describe, expect, it } from "vitest";
import { embedsOnLine, pictureFinder, type EmbedRef } from "@takenotes/core/attachments/pictures";

const refs = (line: string): Array<[string, string, string]> => embedsOnLine(line).map((r) => [r.form, r.target, r.alt]);

describe("what a line shows", () => {
  it("reads both ways of writing a picture, in order", () => {
    expect(refs("a ![Logo](x/logo.png) b ![[Plan.png]]")).toEqual([["markdown", "x/logo.png", "Logo"], ["wiki", "Plan.png", ""]]);
    expect(refs('![](<my shot.png> "title") ![](shot(3).png)')).toEqual([["markdown", "my shot.png", ""], ["markdown", "shot(3).png", ""]]);
    expect(refs("[[Note]] [a](b.png) ![ [x] ![]()")).toEqual([]);
  });

  it("tells words from a size", () => {
    expect(refs("![[a.png|100x145]] ![[a.png|100]] ![[a.png|The plan]]").map((r) => r[2])).toEqual(["", "", "The plan"]);
  });

  it("gives the place in the line", () => {
    const line = "see ![[a.png]]!";
    const [r] = embedsOnLine(line);
    expect(line.slice(r!.from, r!.to)).toBe("![[a.png]]");
  });
});

describe("which file a picture is", () => {
  const files = ["top.png", "Work/pic.png", "Work/attachments/Kitchen plan.png", "Work/attachments/a#1.png", "Archive/pic.png", "Archive/logo.JPG", "Personal/dup.png", "Archive/dup.png", "Archive/deep/one.svg", "Archive/list.txt"]
    .map((relativePath) => ({ relativePath, size: 1, mtimeMs: 1 }));
  const find = pictureFinder(files);
  const at = (target: string, form: EmbedRef["form"] = "wiki", note = "Work/Note.md"): string => {
    const got = find({ target, form }, note);
    return "file" in got ? got.file.relativePath : got.problem;
  };

  it("finds a name anywhere, nearest first", () => {
    expect(at("logo.jpg")).toBe("Archive/logo.JPG");
    expect(at("one.svg")).toBe("Archive/deep/one.svg");
    expect(at("pic.png")).toBe("Work/pic.png");
    expect(at("pic.png", "wiki", "Archive/Note.md")).toBe("Archive/pic.png");
    expect(at("Kitchen plan.png")).toBe("Work/attachments/Kitchen plan.png");
  });

  it("never guesses between two of the same name", () => {
    expect(at("dup.png")).toBe("several");
    expect(at("Personal/dup.png")).toBe("Personal/dup.png");
  });

  it("follows a path from the note and from the top", () => {
    expect(at("attachments/Kitchen%20plan.png", "markdown")).toBe("Work/attachments/Kitchen plan.png");
    expect(at("../Archive/logo.jpg", "markdown")).toBe("Archive/logo.JPG");
    expect(at("/top.png", "markdown")).toBe("top.png");
    expect(at("Archive/logo.jpg", "markdown")).toBe("Archive/logo.JPG");
    expect(at("./pic.png", "markdown")).toBe("Work/pic.png");
    expect(at("attachments\\Kitchen plan.png")).toBe("Work/attachments/Kitchen plan.png");
  });

  it("reads past a size or a page, but not into a name", () => {
    expect(at("pic.png#height=40")).toBe("Work/pic.png");
    expect(at("attachments/a#1.png")).toBe("Work/attachments/a#1.png");
  });

  it("stays inside the workspace, and off the web", () => {
    for (const web of ["https://a.b/top.png", "http://a.b/top.png", "//a.b/top.png"]) expect(at(web, "markdown"), web).toBe("web");
    for (const out of ["../../top.png", "file:///etc/top.png", "C:\\top.png", "\\\\server\\top.png", "data:image/png;base64,AA", "%2e%2e/%2e%2e/x.png", "nothing.png", "Archive/list.txt", "%"]) expect(at(out, "markdown"), out).toBe("missing");
  });
});
