import { describe, expect, it } from "vitest";
import { connectionProblem, saveLabel, workspaceOrigin } from "@takenotes/desktop/renderer/status";

/** The status bar says how the writing is, and what is wrong. A Linux folder
 * names where it lives; nothing is ever shown as saved when it is not. */
describe("where a workspace lives", () => {
  it("says nothing for a folder on this computer", () => {
    for (const kind of ["windows-local", "macos-local", "linux-local"] as const) expect(workspaceOrigin(kind)).toBe("");
  });

  it("names the distribution and user of a Linux folder, from the chosen identity", () => {
    expect(workspaceOrigin("windows-wsl", "Ubuntu", "work")).toBe("WSL · Ubuntu · work");
    expect(workspaceOrigin("windows-wsl", "Ubuntu")).toBe("WSL · Ubuntu");
    expect(workspaceOrigin("windows-wsl")).toBe("WSL");
  });
});

describe("save state in words", () => {
  it("is quiet with nothing to say", () => {
    expect(saveLabel("clean")).toBe("");
  });

  it("gives the time of the last save", () => {
    expect(saveLabel("saved", "10:00")).toBe("Saved 10:00");
    expect(saveLabel("saved")).toBe("Saved");
  });

  it("never says saved for anything else", () => {
    for (const doc of ["unsaved", "saving", "failed", "conflict", "readonly", "deleted", "disconnected", "error"] as const) {
      expect(saveLabel(doc, "10:00")).not.toMatch(/^Saved/);
      expect(saveLabel(doc, "10:00")).not.toBe("");
    }
    expect(saveLabel("unsaved")).toBe("Unsaved changes");
  });
});

describe("connection problems", () => {
  it("is silent while everything works", () => {
    expect(connectionProblem("connected", "saved")).toBe("");
  });

  it("says so when the workspace can't be reached, once", () => {
    expect(connectionProblem("disconnected", "clean")).toBe("Can’t reach this workspace");
    expect(connectionProblem("failed", "saved")).toBe("Can’t reach this workspace");
    expect(connectionProblem("disconnected", "disconnected")).toBe("");
    expect(connectionProblem("reconnecting", "saved")).toBe("Reconnecting…");
  });
});
