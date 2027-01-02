import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderMarkdown } from "../../packages/core/src/markdown/render";
import { AppPreview } from "../../apps/web/src/components/AppPreview";
import { appViews } from "../../apps/web/src/site-content";

const DOCS_README = readFileSync(new URL("../../docs/README.md", import.meta.url), "utf8");

describe("app screenshots on the website", () => {
  it("has a committed picture for every view, theme and width", () => {
    for (const view of appViews) for (const theme of ["light", "dark"] as const) for (const size of ["wide", "small"] as const) {
      const url = view.pictures[theme][size];
      expect(url).toContain(`${view.id}-${theme}${size === "small" ? "-small" : ""}.webp`);
      expect(existsSync(fileURLToPath(new URL(url, "file:///"))), url).toBe(true);
    }
  });

  it("shows one picture with a description, a phone version, and a button per view", () => {
    const html = renderToStaticMarkup(createElement(AppPreview));
    expect((html.match(/<img /g) ?? []).length).toBe(1);
    expect(html).toContain(`alt="${appViews[0]!.alt}"`);
    expect(html).toContain("(max-width: 760px)");
    expect((html.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
    for (const view of appViews) expect(html).toContain(`>${view.label}</button>`);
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
