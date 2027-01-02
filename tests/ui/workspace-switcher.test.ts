import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WorkspaceSwitcher } from "../../apps/desktop/src/renderer/components/ws-switcher";
import type { WorkspaceInfo } from "@takenotes/contracts/ipc";

const noop = (): void => undefined;
const button = (workspace: WorkspaceInfo): string => renderToStaticMarkup(createElement(WorkspaceSwitcher, {
  workspace, recents: [], dirtyCount: 0, noteCount: 1200, onOpenRecent: noop, onOpenFolder: noop, onCreate: noop, onClose: noop,
  onSaveAll: async () => true, onDiscardAll: noop,
}));

describe("workspace button", () => {
  it("shows only the name for a folder on this computer", () => {
    const out = button({ workspaceId: "1", displayName: "Notes", type: "windows-local", connection: "connected" } as WorkspaceInfo);
    expect(out).toContain('aria-label="Workspace, Notes"');
    expect(out).not.toContain("ui-badge");
    expect(out).toContain("1,200 notes");
  });

  it("marks a Linux folder and says which one", () => {
    const out = button({ workspaceId: "1", displayName: "Notes", type: "windows-wsl", distro: "Ubuntu", linuxUser: "work", connection: "connected" } as WorkspaceInfo);
    expect(out).toContain(">WSL<");
    expect(out).toContain('aria-label="Workspace, Notes, WSL · Ubuntu · work"');
  });
});
