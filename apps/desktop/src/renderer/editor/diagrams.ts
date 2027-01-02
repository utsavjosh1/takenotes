import { mixHex, parseHex } from "@takenotes/ui";
import type { Drawer } from "./drawn-blocks";

/**
 * Diagrams written as text (Mermaid), drawn in the colours of the app.
 *
 * The drawing comes from text in a note, which may be someone else's, so only
 * shapes and words get onto the page: no scripts, links or pictures.
 */

type Mermaid = typeof import("mermaid").default;
let mermaid: Mermaid | null = null;
let count = 0;

const TOKENS = [
  "editor", "panel", "side", "selected", "text", "text2", "muted", "line", "control", "accent",
  "ok", "ok-bg", "warn", "warn-bg", "bad", "bad-bg", "graph-1", "graph-2", "graph-3", "graph-4", "graph-5", "graph-6",
] as const;
export type Look = Record<(typeof TOKENS)[number], string>;

function readLook(): Look {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(TOKENS.map((name) => [name, style.getPropertyValue(`--${name}`).trim()])) as Look;
}

/** The colours of the app, by the names the diagrams have for them. */
export function diagramColours(c: Look): Record<string, string | boolean | Record<string, string>> {
  const series = [c["graph-4"], c["graph-3"], c["graph-2"], c["graph-5"], c["graph-6"], c["graph-1"]];
  const soft = (i: number, strength: number): string => mixHex(c.editor, series[i % series.length]!, strength);
  const many: Record<string, string> = {};
  for (let i = 0; i < 12; i++) {
    many[`cScale${i}`] = soft(i, 0.28);
    many[`cScaleLabel${i}`] = c.text;
    many[`cScaleInv${i}`] = c.control;
    many[`cScalePeer${i}`] = soft(i, 0.6);
    many[`pie${i + 1}`] = soft(i, i < 6 ? 0.4 : 0.25);
  }
  for (let i = 0; i < 8; i++) {
    many[`git${i}`] = soft(i, 0.85);
    many[`gitInv${i}`] = c.editor;
    many[`gitBranchLabel${i}`] = c.editor;
    many[`fillType${i}`] = soft(i, 0.2);
  }
  const brightness = (parseHex(c.editor) ?? [255, 255, 255]).reduce((sum, n) => sum + n, 0);
  return {
    ...many,
    darkMode: brightness < 384,
    background: c.editor, mainBkg: c.selected, textColor: c.text, titleColor: c.text, lineColor: c.text2, arrowheadColor: c.text2,
    primaryColor: c.selected, primaryTextColor: c.text, primaryBorderColor: c.accent,
    secondaryColor: c.side, secondaryTextColor: c.text, secondaryBorderColor: c.control,
    tertiaryColor: c.panel, tertiaryTextColor: c.text, tertiaryBorderColor: c.control,
    nodeBorder: c.accent, nodeTextColor: c.text, clusterBkg: c.panel, clusterBorder: c.control, edgeLabelBackground: c.editor,
    noteBkgColor: c["warn-bg"], noteTextColor: c.text, noteBorderColor: c.warn,
    actorBkg: c.selected, actorBorder: c.accent, actorTextColor: c.text, actorLineColor: c.control, signalColor: c.text2, signalTextColor: c.text,
    labelBoxBkgColor: c.side, labelBoxBorderColor: c.control, labelTextColor: c.text, loopTextColor: c.text,
    sectionBkgColor: c.panel, sectionBkgColor2: c.panel, altSectionBkgColor: c.editor, gridColor: c.line, todayLineColor: c.bad,
    taskBkgColor: c.selected, taskBorderColor: c.accent, taskTextColor: c.text, taskTextLightColor: c.text, taskTextDarkColor: c.text, taskTextOutsideColor: c.text,
    activeTaskBkgColor: c["warn-bg"], activeTaskBorderColor: c.warn, doneTaskBkgColor: c["ok-bg"], doneTaskBorderColor: c.ok,
    critBkgColor: c["bad-bg"], critBorderColor: c.bad, critTextColor: c.text,
    pieStrokeColor: c.editor, pieOuterStrokeColor: c.line, pieSectionTextColor: c.text, pieTitleTextColor: c.text, pieLegendTextColor: c.text,
    commitLabelColor: c.text, commitLabelBackground: c.side, tagLabelColor: c.text, tagLabelBackground: c.side, tagLabelBorder: c.control,
    quadrant1Fill: c.selected, quadrant2Fill: c.panel, quadrant3Fill: c.editor, quadrant4Fill: c.panel,
    quadrant1TextFill: c.text, quadrant2TextFill: c.text, quadrant3TextFill: c.text, quadrant4TextFill: c.text,
    quadrantPointFill: c.accent, quadrantPointTextFill: c.text, quadrantXAxisTextFill: c.text2, quadrantYAxisTextFill: c.text2, quadrantTitleFill: c.text,
    quadrantInternalBorderStrokeFill: c.line, quadrantExternalBorderStrokeFill: c.control,
    xyChart: {
      backgroundColor: c.editor, titleColor: c.text, plotColorPalette: [soft(0, 0.6), c.accent, ...series.slice(1)].join(", "),
      xAxisLabelColor: c.text2, xAxisTitleColor: c.text, xAxisTickColor: c.control, xAxisLineColor: c.control,
      yAxisLabelColor: c.text2, yAxisTitleColor: c.text, yAxisTickColor: c.control, yAxisLineColor: c.control,
    },
  };
}

const SHAPES = new Set([
  "svg", "g", "defs", "title", "desc", "rect", "circle", "ellipse", "line", "polyline", "polygon", "path", "text", "tspan", "textpath",
  "marker", "clippath", "mask", "pattern", "lineargradient", "radialgradient", "stop", "symbol", "use",
  "filter", "fedropshadow", "feoffset", "fegaussianblur", "feflood", "fecomposite", "femerge", "femergenode",
]);
/** What happens to an element of a drawing: links keep only what is in them. */
export const shapeRule = (name: string): "keep" | "unwrap" | "drop" => (SHAPES.has(name.toLowerCase()) ? "keep" : name.toLowerCase() === "a" ? "unwrap" : "drop");
/** No handlers, and nothing that points outside the drawing. */
export function attributeStays(name: string, value: string): boolean {
  if (/^(on|cursor$)/i.test(name)) return false;
  if (/(^|:)href$/i.test(name)) return value.startsWith("#");
  return !/url\(\s*["']?(?!["']?#)/i.test(value) && !/@import|expression\(|javascript:/i.test(value);
}

function clean(element: Element): void {
  for (const child of [...element.children]) {
    const rule = shapeRule(child.localName);
    if (rule === "drop") { child.remove(); continue; }
    clean(child);
    if (rule === "unwrap") child.replaceWith(...child.childNodes);
  }
  for (const attribute of [...element.attributes]) if (!attributeStays(attribute.name, attribute.value)) element.removeAttributeNode(attribute);
}

/** A drawing gets smaller to fit, but not so small that it can't be read. */
const SMALLEST = 0.65;
/** About as wide as the page. */
const COLUMN = 700;
/** Asked to fit in this, a long row of steps goes down the page instead. */
export const NARROW = 600;

/** Whole dates run into each other under a plan, so it says the day, or the
 * month when it goes over more than one year. A plan may set its own. */
export const planDates = (source: string): string => (new Set(source.match(/\b(?:19|20)\d\d(?=-)/g)).size > 1 ? "%b %Y" : "%d %b");

async function draw(source: string, into: HTMLElement): Promise<void> {
  const config = { theme: "base" as const, themeVariables: diagramColours(readLook()), fontFamily: getComputedStyle(document.body).fontFamily, gantt: { useWidth: COLUMN, axisFormat: planDates(source) } };
  const id = `wys-diagram-${++count}`;
  let drawn = await mermaid!.render(id, source, { config });
  if (drawn.width * SMALLEST > COLUMN) drawn = await mermaid!.render(id, source, { config, availableWidth: NARROW });
  const { svg, width, diagramType } = drawn;
  const drawing = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  if (drawing.localName !== "svg") throw new Error("The drawing could not be read.");
  clean(drawing);
  drawing.style.setProperty("width", "100%");
  drawing.style.setProperty("max-width", `${Math.ceil(width)}px`);
  drawing.style.setProperty("min-width", `${Math.ceil(width * SMALLEST)}px`);
  if (!drawing.hasAttribute("aria-label") && !drawing.hasAttribute("aria-labelledby")) drawing.setAttribute("aria-label", `Diagram (${diagramType})`);
  into.replaceChildren(document.importNode(drawing, true));
}

async function load(): Promise<void> {
  const loaded = (await import("mermaid")).default;
  loaded.initialize({ startOnLoad: false, securityLevel: "stricter", theme: "base", suppressErrorRendering: true });
  mermaid = loaded;
}

export const diagramDrawer: Drawer = {
  ready: () => mermaid !== null,
  load,
  draw,
  look: () => Object.values(readLook()).join(" "),
  problem: (error) => {
    const line = (error as { line?: unknown } | null)?.line;
    return typeof line === "number" ? `There is a mistake on line ${line}, so this diagram is shown as written.` : "This diagram can't be drawn, so it is shown as written.";
  },
};
