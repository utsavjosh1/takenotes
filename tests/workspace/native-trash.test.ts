import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NativeFileAdapter } from "@takenotes/desktop/main/workspace/file-adapter";

const kind = process.platform === "win32" ? "windows-local" as const : process.platform === "darwin" ? "macos-local" as const : "linux-local" as const;

describe("moving to the system trash", () => {
  let root: string;
  const sent: string[] = [];
  const adapter = new NativeFileAdapter(async (path) => { sent.push(path); });
  beforeEach(() => {
    sent.length = 0;
    root = mkdtempSync(join(tmpdir(), "takenotes-trash-"));
    mkdirSync(join(root, "Work", "Plans"), { recursive: true });
    writeFileSync(join(root, "Work", "Plans", "a.md"), "a");
  });
  afterEach(() => { rmSync(root, { recursive: true, force: true }); });

  it("sends a folder whole, in one piece, so it can be put back whole", async () => {
    expect(await adapter.trash(root, kind, "Work")).toEqual({ ok: true });
    expect(sent).toEqual([join(root, "Work")]);
  });

  it("never sends the workspace itself or anything outside it", async () => {
    for (const path of ["", ".", "..", "../other", "Work/../.."]) expect(await adapter.trash(root, kind, path), path).toHaveProperty("error");
    expect(sent).toEqual([]);
  });

  it("says so when the system has no trash for it", async () => {
    const none = new NativeFileAdapter(async () => { throw new Error("no trash"); });
    expect(await none.trash(root, kind, "Work")).toHaveProperty("error.code", "INTERNAL_ERROR");
  });
});
