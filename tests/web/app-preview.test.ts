import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { renderMarkdown } from "../../packages/core/src/markdown/render";
import { AppPreview } from "../../apps/web/src/components/AppPreview";
import { appViews, details, type Picture } from "../../apps/web/src/pictures";

const DOCS_README = readFileSync(new URL("../../docs/README.md", import.meta.url), "utf8");

/** Width and height from a lossy WebP file's own header. */
function webpSize(file: string): number[] {
  const bytes = readFileSync(new URL(`../../apps/web/src/assets/${basename(file)}`, import.meta.url));
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

describe("app screenshots on the website", () => {
  const pictures = [...appViews.map(({ picture }) => picture), ...Object.values(details)] as Picture[];

  it("are committed in both themes, with their real size written down", () => {
    for (const picture of pictures) {
      for (const [file, width, height] of [
        ...(["light", "dark"] as const).map((t) => [picture.wide[t], picture.width, picture.height] as const),
        ...(["light", "dark"] as const).flatMap((t) => picture.small ? [[picture.small[t], picture.small.width, picture.small.height] as const] : []),
      ]) expect(webpSize(file), file).toEqual([width, height]);
      expect(picture.wide.light).toContain("light");
      expect(picture.wide.dark).toBe(picture.wide.light.replace("light", "dark"));
    }
  });

  it("show one picture with a description, a phone version, and a button per view", () => {
    const html = renderToStaticMarkup(createElement(AppPreview));
    expect((html.match(/<img /g) ?? []).length).toBe(1);
    expect(html).toContain(`alt="${appViews[0]!.picture.alt}"`);
    expect(html).toContain("(max-width: 760px)");
    expect((html.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
    for (const view of appViews) expect(html).toContain(`>${view.label}</button>`);
  });

  it("follow the computer's theme in the built page, where the theme isn't known", () => {
    expect(renderToStaticMarkup(createElement(AppPreview))).toContain("(prefers-color-scheme: dark)");
  });
});

describe("docs README renders as normal markdown (not raw source)", () => {
  it("renders headings, fences, tables, links without raw markers", () => {
    const { html } = renderMarkdown(DOCS_README);
    // Normal: structured HTML.
    expect(html).toContain("<h1");
    expect(html).toContain("Docs — takenotes");
    expect(html).toContain("<pre");
    expect(html).toContain("<table");
    expect(html).toContain("<a href=");
    // Not raw: no visible markdown syntax leaking into the view.
    expect(html).not.toContain("```txt");
    expect(html).not.toContain("| Doc |");
    expect(html).not.toContain("# Docs — takenotes");
    expect(html).not.toContain("[architecture.md]");
  });

  it("still escapes hostile HTML", () => {
    const { html } = renderMarkdown("# Hi\n\n<script>alert(1)</script>\n");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
