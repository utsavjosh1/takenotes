import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function rendererSource(...parts: string[]): string {
  return readFileSync(join(__dirname, "..", "..", "apps", "desktop", "src", "renderer", ...parts), "utf8");
}

/** A busy day must stay readable, and everything it hides must be one press
 * away, by keyboard too. */
describe("calendar with a lot in it", () => {
  const calendar = rendererSource("components", "calendar-pane.tsx");
  const hours = rendererSource("components", "hour-grid.tsx");

  it("shows a few in a month cell and opens the day for the rest", () => {
    expect(calendar).toContain("items.slice(0, MONTH_VISIBLE)");
    expect(calendar).toMatch(/<button[^>]*className="more"[^>]*onClick=\{onOpenDay\}/);
  });

  it("opens things without a time in place", () => {
    expect(hours).toContain("items.slice(0, FEW)");
    expect(hours).toContain("Show less");
    expect(hours).toMatch(/<button[^>]*className="more"[^>]*aria-expanded=\{all\}/);
  });

  it("draws events and tasks in one way everywhere", () => {
    expect(calendar).toContain("<DayItem");
    expect(hours).toContain("<DayItem");
  });
});
