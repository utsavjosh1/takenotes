import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NoteService } from "@takenotes/desktop/main/services/note-service";
import { WorkspaceService } from "@takenotes/desktop/main/services/workspace-service";
import { NativeFileAdapter } from "@takenotes/desktop/main/workspace/file-adapter";
import { WorkspaceRegistry } from "@takenotes/desktop/main/workspace/registry";

/** The one way the window gets a picture: through the real service and adapter. */
describe("reading a picture for a note", () => {
  let base: string;
  let root: string;
  let notes: NoteService;
  let workspaces: WorkspaceService;
  let id: string;
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]);

  beforeEach(() => {
    base = mkdtempSync(path.join(tmpdir(), "tn-picture-"));
    root = path.join(base, "notes");
    mkdirSync(path.join(root, "Work"), { recursive: true });
    writeFileSync(path.join(root, "Work/pic.PNG"), bytes);
    writeFileSync(path.join(base, "secret.png"), "secret");
    workspaces = new WorkspaceService(new WorkspaceRegistry());
    notes = new NoteService(workspaces, {
      native: new NativeFileAdapter(async () => undefined),
      wslRequest: async () => { throw new Error("must not reach the helper"); },
      hasWslSession: () => true,
    });
    id = workspaces.registerLocal("Notes", root, "linux-local").id;
  });

  afterEach(() => rmSync(base, { recursive: true, force: true }));

  const code = async (rel: string, workspace = id): Promise<string> => {
    const out = await notes.readPicture(workspace, rel);
    return "error" in out ? out.error.code : "read";
  };

  it("gives the exact bytes and their type, and changes nothing", async () => {
    const out = await notes.readPicture(id, "Work/pic.PNG");
    if ("error" in out) throw new Error(out.error.code);
    expect(Buffer.from(out.result.bytes)).toEqual(bytes);
    expect(out.result.type).toBe("image/png");
    expect(readdirSync(path.join(root, "Work"))).toEqual(["pic.PNG"]);
  });

  it("opens picture files only", async () => {
    writeFileSync(path.join(root, "note.md"), "x");
    mkdirSync(path.join(root, "folder.png"));
    for (const rel of ["note.md", "Work", "pic.png.exe", "folder.png"]) expect(await code(rel), rel).toBe("INVALID_REQUEST");
    expect(await code("gone.png")).toBe("NOT_FOUND");
  });

  it("stays inside the workspace", async () => {
    for (const rel of ["../secret.png", "Work/../../secret.png", path.join(base, "secret.png")]) expect(["INVALID_PATH", "OUTSIDE_ROOT"], rel).toContain(await code(rel));
  });

  it.skipIf(process.platform === "win32")("does not follow a link out of the workspace", async () => {
    symlinkSync(path.join(base, "secret.png"), path.join(root, "link.png"));
    symlinkSync(base, path.join(root, "out"));
    expect(await code("link.png")).toBe("OUTSIDE_ROOT");
    expect(await code("out/secret.png")).toBe("OUTSIDE_ROOT");
  });

  it("refuses a picture over 50 MB before reading it", async () => {
    truncateSync(path.join(root, "Work/pic.PNG"), 50 * 1024 * 1024 + 1);
    expect(await code("Work/pic.PNG")).toBe("TOO_LARGE");
  });

  it("says that Linux folders can't show pictures yet", async () => {
    const wsl = workspaces.registerWsl("WSL", "/home/u/notes", "Ubuntu", "u").id;
    expect(await code("pic.png", wsl)).toBe("INVALID_REQUEST");
  });
});
