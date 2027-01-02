import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function rendererSource(...parts: string[]): string {
  return readFileSync(join(__dirname, "..", "..", "apps", "desktop", "src", "renderer", ...parts), "utf8");
}

/** ADR-0011: Today gathers what is planned, due and recent, plus the way to the
 * daily note. It is never the daily file itself, and never creates it silently. */
describe("Today page", () => {
  const page = rendererSource("components", "pages.tsx");

  it("shows every section, not only task lists", () => {
    for (const section of ["Overdue", "Planned", "Due today", "Recent notes", "Create today’s note"]) {
      expect(page).toContain(section);
    }
  });

  it("only acts through callbacks", () => {
    expect(page).not.toMatch(/getBridge|workspaceIndex|daily\.create|file\.write/i);
  });

  it("App feeds the aggregate from the index + recents, via the command registry", () => {
    const app = rendererSource("App.tsx");
    const pages = rendererSource("components", "page-body.tsx");
    expect(app).toContain("dailyNotePath(todayKey)");
    expect(app).toContain("executeCommand={commandsApi.executeCommand}");
    expect(app).toContain("recents.recents.filter");
    expect(pages).toContain('executeCommand("note.new")');
    expect(pages).toContain('executeCommand("task.new")');
    expect(pages).toContain('executeCommand("note.openToday")');
  });
});
