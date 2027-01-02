import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import mermaid from "mermaid";
import { attributeStays, diagramColours, diagramDrawer, NARROW, planDates, shapeRule, type Look } from "../../apps/desktop/src/renderer/editor/diagrams";
import { findDrawnBlocks } from "../../apps/desktop/src/renderer/editor/drawn-blocks";
import { noteLanguage } from "../../apps/desktop/src/renderer/editor/maths";
import { colors, contrastRatio, publicColors } from "../../packages/ui/src/theme";

const blocks = (doc: string) => findDrawnBlocks(EditorState.create({ doc, extensions: [noteLanguage(false)] }));
const lookOf = (theme: "light" | "dark"): Look => Object.fromEntries(Object.entries(publicColors).map(([name, key]) => [name, colors[theme][key]])) as Look;

describe("diagrams in a note", () => {
  it("finds them, with the steps in their text kept", () => {
    expect(blocks("```mermaid\nmindmap\n  a\n    b\n```\n").map((b) => [b.kind, b.source])).toEqual([["diagram", "mindmap\n  a\n    b"]]);
    expect(blocks("> ~~~Mermaid {x}\n> graph TD\n>   A --> B\n> ~~~\n")).toMatchObject([{ kind: "diagram", source: "graph TD\n  A --> B", quoted: true }]);
    expect(blocks("- a\n\n  ```mmd\n  graph TD\n    A\n  ```\n")).toMatchObject([{ source: "graph TD\n  A", outer: 1 }]);
  });
  it("leaves other code and unfinished diagrams as text", () => {
    for (const doc of ["```js\na\n```\n", "```\ngraph TD\n```\n", "```mermaid\ngraph TD\n", "```mermaid\n```\n"]) expect(blocks(doc)).toEqual([]);
  });

  it("lets only shapes and words onto the page", () => {
    expect(["g", "path", "text", "linearGradient"].map(shapeRule)).toEqual(["keep", "keep", "keep", "keep"]);
    expect(["script", "foreignObject", "image", "style", "iframe", "animate", "set"].map(shapeRule)).toEqual(Array(7).fill("drop"));
    expect(shapeRule("a")).toBe("unwrap");
  });
  it("drops handlers and everything that points outside", () => {
    expect(attributeStays("marker-end", "url(#arrow)")).toBe(true);
    expect(attributeStays("href", "#shape")).toBe(true);
    for (const [name, value] of [["onclick", "x()"], ["ONLOAD", "x()"], ["href", "https://a.bc"], ["xlink:href", "javascript:x"], ["fill", "url(https://a.bc/x)"], ["style", "fill: url('//a.bc')"], ["style", "background:url( \"data:x\")"]]) expect(attributeStays(name!, value!)).toBe(false);
  });

  it.each(["light", "dark"] as const)("has words that can be read, %s", (theme) => {
    const c = diagramColours(lookOf(theme)) as Record<string, string>;
    expect(c.darkMode).toBe(theme === "dark");
    for (const [words, under] of [["nodeTextColor", "mainBkg"], ["textColor", "background"], ["noteTextColor", "noteBkgColor"], ["critTextColor", "critBkgColor"], ["pieSectionTextColor", "pie1"], ["pieSectionTextColor", "pie3"], ["cScaleLabel0", "cScale0"], ["cScaleLabel3", "cScale3"]] as const) expect(contrastRatio(c[words]!, c[under]!), `${words} on ${under}`).toBeGreaterThanOrEqual(4.5);
  });
  it("turns a long row of steps, so that all of it is in view", async () => {
    const row = `graph LR\n${Array.from({ length: 9 }, (_, i) => `  N${i}[Step number ${i}] --> N${i + 1}[Step number ${i + 1}]`).join("\n")}`;
    expect((await mermaid.render("c", row)).width).toBeGreaterThan(1500);
    expect((await mermaid.render("c", row, { availableWidth: NARROW })).width).toBeLessThan(NARROW);
  });
  it("writes dates under a plan that fit", () => {
    expect(planDates("gantt\n a: 2026-01-01, 3d\n b: 2026-02-01, 3d")).toBe("%d %b");
    expect(planDates("gantt\n a: 2026-01-01, 2027-02-01")).toBe("%b %Y");
  });
  it("draws with them, and names the line of a mistake", async () => {
    const config = { theme: "base" as const, themeVariables: diagramColours(lookOf("light")) };
    expect((await mermaid.render("a", "graph TD\n  A --> B", { config })).svg).toContain(colors.light["surface-selected"]);
    const error: unknown = await mermaid.render("b", "graph TD\n  A --> B\n  B -->", { config }).catch((e: unknown) => e);
    expect(diagramDrawer.problem(error)).toBe("There is a mistake on line 3, so this diagram is shown as written.");
    expect(diagramDrawer.problem(new Error("x"))).not.toContain("line");
  });
});
