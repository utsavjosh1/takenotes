import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPTS = join(__dirname, "..", "..", "tools", "scripts");

describe("scripts start on Windows", () => {
  // There these are .cmd files. Node fails with ENOENT (or EINVAL for the
  // .cmd name) unless a shell starts them.
  it("no script starts npm or npx without a shell", () => {
    const direct = /\b(?:spawn|spawnSync|execFile|execFileSync|run)\(\s*["'`](?:npx|npm)(?:\.cmd)?["'`]/;
    const files = readdirSync(SCRIPTS).filter((name) => name.endsWith(".mjs"));
    expect(files).toContain("dev.mjs");
    expect(files.filter((name) => direct.test(readFileSync(join(SCRIPTS, name), "utf8")))).toEqual([]);
  });
});
