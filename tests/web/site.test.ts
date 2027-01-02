import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { blogPosts, findPost } from "../../apps/web/src/blog-content";
import { Blog, BlogArticle, BlogNotFound } from "../../apps/web/src/components/Blog";
import { pageFromHash, postHref } from "../../apps/web/src/navigation";
import { appViews, downloads, features, limits, sampleFile, site } from "../../apps/web/src/site-content";
import { parseTheme, resolveTheme } from "../../apps/web/src/theme";

describe("web navigation", () => {
  it("keeps landing-page anchors separate from blog routes", () => {
    for (const hash of ["", "#top", "#features", "#faq", "#download"]) {
      expect(pageFromHash(hash)).toEqual({ kind: "home" });
    }
    expect(pageFromHash("#/blog")).toEqual({ kind: "blog" });
    expect(pageFromHash("#/blog/")).toEqual({ kind: "blog" });
  });

  it("resolves static-host article permalinks and section links", () => {
    const slug = "your-notes-are-files";
    expect(pageFromHash(postHref(slug))).toEqual({ kind: "post", slug });
    expect(pageFromHash(`${postHref(slug)}?section=2`)).toEqual({ kind: "post", slug, section: 2 });
    expect(pageFromHash(`${postHref(slug)}/`)).toEqual({ kind: "post", slug });
  });

  it("rejects malformed routes without throwing or treating them as home", () => {
    for (const hash of ["#/other", "#/blog/a/b", "#/blog/%E0%A4%A", "#/blog/a?section=0", "#/blog/a?section=-1", "#/blog/a?section=1000"]) {
      expect(pageFromHash(hash)).toEqual({ kind: "not-found" });
    }
    expect(findPost("missing-story")).toBeUndefined();
  });
});

describe("website theme preference", () => {
  it("uses the system theme only when there is no valid stored preference", () => {
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme(null, false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("ignores malformed or cleared storage", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    for (const value of [undefined, null, "", "system", "unexpected", "DARK"]) {
      expect(parseTheme(value)).toBeNull();
    }
  });
});

describe("blog content and rendering", () => {
  it("has unique routable articles, and readable bodies", () => {
    expect(new Set(blogPosts.map((post) => post.slug)).size).toBe(blogPosts.length);
    for (const post of blogPosts) {
      expect(findPost(post.slug)).toBe(post);
      expect(pageFromHash(postHref(post.slug))).toMatchObject({ kind: "post", slug: post.slug });
      expect(post.sections.length).toBeGreaterThan(0);
      expect(post.sections.every((section) => section.heading && section.paragraphs.length)).toBe(true);
    }
  });

  it("renders the listing with discoverable article links", () => {
    const html = renderToStaticMarkup(createElement(Blog));
    for (const post of blogPosts) expect(html).toContain(`href="${postHref(post.slug)}"`);
    expect((html.match(/<h1[ >]/g) ?? []).length).toBe(1);
  });

  it("renders accessible article sections and a return path", () => {
    for (const post of blogPosts) {
      const html = renderToStaticMarkup(createElement(BlogArticle, { post }));
      expect(html).toContain('href="#/blog"');
      expect((html.match(/<h1[ >]/g) ?? []).length).toBe(1);
      post.sections.forEach((_, index) => {
        expect(html).toContain(`id="article-section-${index + 1}"`);
        expect(html).toContain(`href="${postHref(post.slug)}?section=${index + 1}"`);
      });
    }
  });

  it("offers a recovery path for missing stories", () => {
    const html = renderToStaticMarkup(createElement(BlogNotFound));
    expect(html).toContain('href="#/blog"');
    expect(html).toContain("See all posts");
  });
});

describe("website wording", () => {
  const words = [
    JSON.stringify([features, limits, blogPosts, appViews.map(({ caption, alt }) => [caption, alt])]),
    ...[createElement(Blog), createElement(BlogNotFound)].map((page) => renderToStaticMarkup(page)),
    readFileSync(new URL("../../apps/web/src/App.tsx", import.meta.url), "utf8"),
    readFileSync(new URL("../../apps/web/index.html", import.meta.url), "utf8"),
  ].join("\n");

  // The habits that made the first version read as machine-written.
  it("keeps out em dashes, decorative marks and stock phrases", () => {
    expect(words).not.toMatch(/[—✳✨]/);
    expect(words).not.toMatch(/\b(seamless|effortless|elevate|unlock|empower|delve|thoughtful(ly)?|a little|quiet(er)? home|walled garden|peace of mind|out of (the|your) way)\b/i);
  });

  it("shows the same note on disk as in the picture", () => {
    expect(sampleFile.path).toContain("Kitchen garden.md");
    for (const line of ["Measure the beds", "Order tomato and basil seeds", "Mend the cold frame", "Turn the compost"]) expect(sampleFile.text).toContain(line);
  });

  it("names the files the release workflow builds", () => {
    expect(downloads.map(({ file }) => file.replace(site.version, "X"))).toEqual([
      "takenotes-X-win-x64.exe", "takenotes-X-win-x64.zip", "takenotes-X-mac-arm64.dmg", "takenotes-X-mac-x64.dmg", "takenotes-X-linux-amd64.deb", "takenotes-X-linux-x86_64.AppImage",
    ]);
  });
});
