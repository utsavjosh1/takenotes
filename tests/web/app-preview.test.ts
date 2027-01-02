import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderMarkdown } from "../../packages/core/src/markdown/render";
import { Compare } from "../../apps/web/src/components/AppPreview";
import { pictures, type Picture } from "../../apps/web/src/site-content";

const DOCS_README = readFileSync(new URL("../../docs/README.md", import.meta.url), "utf8");

describe("app screenshots on the website", () => {
  it("has a committed file for every picture", () => {
    for (const picture of Object.values(pictures) as Picture[]) for (const set of [picture.wide, picture.small]) for (const url of Object.values(set ?? {})) {
      expect(existsSync(fileURLToPath(new URL(url, "file:///"))), url).toBe(true);
    }
  });

  it("shows the note in the app beside its own file, with a line the keyboard can move", () => {
    const html = renderToStaticMarkup(createElement(Compare));
    expect(html).toContain(`alt="${pictures.write.alt}"`);
    expect(html).toContain("(max-width: 760px)");
    expect(html).toContain("# Kitchen garden");
    expect(html).toMatch(/type="range"[^>]*aria-label=/);
    expect(html).toContain(">In the app</button>");
    expect(html).toContain(">As a file</button>");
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
