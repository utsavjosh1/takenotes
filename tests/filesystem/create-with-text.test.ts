import { mkdtempSync, promises as fs, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTextFile } from "@takenotes/desktop/main/workspace/local-workspace";

describe("making a note with its text", () => {
  let root: string;
  beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), "dn-create-")); });
  afterEach(() => { vi.restoreAllMocks(); rmSync(root, { recursive: true, force: true }); });

  it("writes the text in one step", async () => {
    expect(await createTextFile(root, "linux-local", "sub/Copy.md", "words\n")).toHaveProperty("revision");
    expect(readFileSync(path.join(root, "sub/Copy.md"), "utf8")).toBe("words\n");
  });
  it("leaves no empty file when the disk is full", async () => {
    vi.spyOn(fs, "writeFile").mockImplementation(async (file) => {
      writeFileSync(file as string, "");
      throw Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" });
    });
    expect(await createTextFile(root, "linux-local", "Copy.md", "words\n")).toMatchObject({ error: { detail: "ENOSPC" } });
    expect(readdirSync(root)).toEqual([]);
  });
  it("never touches a file that was already there", async () => {
    writeFileSync(path.join(root, "Copy.md"), "mine");
    expect(await createTextFile(root, "linux-local", "Copy.md", "words\n")).toMatchObject({ error: { code: "ALREADY_EXISTS" } });
    expect(readFileSync(path.join(root, "Copy.md"), "utf8")).toBe("mine");
  });
});
