import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { moveRovingIndex } from "../../packages/ui/src/behavior";

function uiSource(name: string): string {
  return readFileSync(join(__dirname, "..", "..", "packages", "ui", "src", name), "utf8");
}

function rendererSource(name: string): string {
  return readFileSync(
    join(__dirname, "..", "..", "apps", "desktop", "src", "renderer", name),
    "utf8",
  );
}

/** Phase 6c gate: one shared roving-tabindex mapping behind the settings
 * tablist, the tab strip, and context menus — arrows wrap, Home/End jump,
 * orientation gates the axis, anything else stays native. */
describe("moveRovingIndex", () => {
  it("moves forward/backward with wrap", () => {
    expect(moveRovingIndex(0, 3, "ArrowRight")).toBe(1);
    expect(moveRovingIndex(2, 3, "ArrowRight")).toBe(0);
    expect(moveRovingIndex(0, 3, "ArrowLeft")).toBe(2);
    expect(moveRovingIndex(1, 3, "ArrowDown")).toBe(2);
    expect(moveRovingIndex(0, 3, "ArrowUp")).toBe(2);
  });

  it("jumps on Home/End", () => {
    expect(moveRovingIndex(2, 5, "Home")).toBe(0);
    expect(moveRovingIndex(0, 5, "End")).toBe(4);
  });

  it("gates the axis by orientation", () => {
    expect(moveRovingIndex(1, 4, "ArrowDown", "horizontal")).toBe(null);
    expect(moveRovingIndex(1, 4, "ArrowRight", "horizontal")).toBe(2);
    expect(moveRovingIndex(1, 4, "ArrowRight", "vertical")).toBe(null);
    expect(moveRovingIndex(1, 4, "ArrowUp", "vertical")).toBe(0);
    expect(moveRovingIndex(1, 4, "Home", "vertical")).toBe(0);
  });

  it("leaves other keys to native behavior", () => {
    expect(moveRovingIndex(1, 4, "Enter")).toBe(null);
    expect(moveRovingIndex(1, 4, " ")).toBe(null);
    expect(moveRovingIndex(1, 4, "Delete")).toBe(null);
    expect(moveRovingIndex(1, 4, "Tab")).toBe(null);
  });

  it("clamps out-of-range input and refuses empty lists", () => {
    expect(moveRovingIndex(9, 3, "ArrowRight")).toBe(0);
    expect(moveRovingIndex(-2, 3, "ArrowLeft")).toBe(2);
    expect(moveRovingIndex(0, 0, "ArrowRight")).toBe(null);
    expect(moveRovingIndex(0, 1, "ArrowRight")).toBe(0);
    expect(moveRovingIndex(Number.NaN, 3, "ArrowRight")).toBe(null);
  });
});

/** Wiring audits: the components above can't render in the node harness,
 * so these tripwires fail if the tablist/tabs/menu/tree/skip-link
 * semantics regress — update deliberately, never silently. */
describe("keyboard wiring", () => {
  it("settings nav is a vertical tablist with a labelled panel", () => {
    const source = rendererSource(join("components", "settings.tsx"));
    expect(source).toContain('role="tablist"');
    expect(source).toContain('aria-orientation="vertical"');
    expect(source).toContain('role="tab"');
    expect(source).toContain('role="tabpanel"');
    expect(source).toContain("moveRovingIndex");
  });

  it("tab strip roves with automatic activation (shared Tabs)", () => {
    const tabs = uiSource(join("dom", "tabs.tsx"));
    expect(tabs).toContain("data-tab-id");
    expect(tabs).toContain("tabMove");
    expect(tabs).toContain('"Delete"');
    expect(tabs).toContain("e.button === 1");
    // The desktop strip is only an adapter over the shared component.
    const adapter = rendererSource(join("components", "overlays.tsx"));
    expect(adapter).toContain("<Tabs");
    expect(adapter).toContain("onReorder");
  });

  it("context menu arrows between items and returns focus (shared Menu)", () => {
    const menu = uiSource(join("dom", "menu.tsx"));
    expect(menu).toContain("menuMove");
    expect(menu).toContain('role="menu"');
    const hook = uiSource(join("dom", "use-overlay.ts"));
    expect(hook).toContain("opener");
    expect(hook).toContain('"Escape"');
    expect(rendererSource(join("components", "overlays.tsx"))).toContain('label="Actions"');
  });

  it("file tree exposes one Tab stop with travelling focus", () => {
    const tree = rendererSource(join("components", "tree.tsx"));
    expect(tree).toContain("tabbableRel");
    const hook = rendererSource(join("hooks", "use-file-tree.ts"));
    expect(hook).toContain('?.focus({ preventScroll: true })');
  });

  it("search results rove with Enter-to-open", () => {
    const source = rendererSource(join("components", "search.tsx"));
    expect(source).toContain("moveRovingIndex");
    expect(source).toContain("data-search-idx");
    expect(source).toContain("tabIndex: i === focused ? 0 : -1");
  });

  it("favourites and recent notes are one Tab stop", () => {
    const source = rendererSource(join("components", "favorites.tsx"));
    expect(source).toContain("moveRovingIndex");
    expect(source).toContain("tabIndex: i === at ? 0 : -1");
  });

  it("Delete needs the keyboard to be in the file list", () => {
    const source = rendererSource(join("hooks", "use-global-keyboard.ts"));
    expect(source).toMatch(/e\.key === "Delete" && sel && inTree/);
    expect(source).toMatch(/e\.key === "Backspace" && sel && inTree/);
  });

  it("tags rows rove across tree and flat modes", () => {
    const source = rendererSource(join("components", "tags.tsx"));
    expect(source).toContain("moveRovingIndex");
    expect(source).toContain("data-tag-idx");
    expect(source).toContain("tabIndex={i === at ? 0 : -1}");
  });

  it("properties sections rove with rename-input guard", () => {
    const source = rendererSource(join("components", "properties-view.tsx"));
    expect(source).toContain("moveRovingIndex");
    expect(source).toContain("data-prop-idx");
    expect(source).toContain("data-allprop-idx");
    expect(source).toContain('tagName === "INPUT"');
  });

  it("skip link targets a labelled main region", () => {
    const source = rendererSource("App.tsx");
    expect(source).toContain('className="skip-link"');
    expect(source).toContain('href="#main-content"');
    expect(rendererSource(join("components", "note-area.tsx"))).toContain('id="main-content"');
  });
});
