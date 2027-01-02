import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { blogPosts, findPost } from "../../apps/web/src/blog-content";
import { Blog, BlogArticle, BlogNotFound } from "../../apps/web/src/components/Blog";
import { pageFromHash, postHref } from "../../apps/web/src/navigation";
import { appViews, detectSystem, forCoders, limits, site, systems } from "../../apps/web/src/site-content";
import hosting from "../../apps/web/vercel.json";
import { parseDocument } from "../../packages/core/src/index/document";
import { dayName, isoDate, nextDays, noteFile, notePath, openTasks } from "../../apps/web/src/line";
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
    JSON.stringify([forCoders, limits, blogPosts, systems, appViews.map(({ caption, alt }) => [caption, alt])]),
    ...[createElement(Blog), createElement(BlogNotFound)].map((page) => renderToStaticMarkup(page)),
    readFileSync(new URL("../../apps/web/src/App.tsx", import.meta.url), "utf8"),
    readFileSync(new URL("../../apps/web/index.html", import.meta.url), "utf8"),
  ].join("\n");

  // The habits that made the first version read as machine-written.
  it("keeps out em dashes, decorative marks and stock phrases", () => {
    expect(words).not.toMatch(/[—✳✨]/);
    expect(words).not.toMatch(/\b(seamless|effortless|elevate|unlock|empower|delve|thoughtful(ly)?|a little|quiet(er)? home|walled garden|peace of mind|out of (the|your) way)\b/i);
  });

  it("doesn't put one system before the others", () => {
    expect(words).not.toMatch(/Windows(?: 11)? first/i);
  });
});

describe("the line a visitor types", () => {
  const date = new Date(2027, 0, 3);

  it("offers today and the six days after it, across a month end and a clock change", () => {
    expect(nextDays(new Date(2027, 0, 29, 23, 30)).map(isoDate)).toEqual(["2027-01-29", "2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02", "2027-02-03", "2027-02-04"]);
    expect(new Set(nextDays(new Date(2027, 2, 26)).map(dayName)).size).toBe(7);
  });

  it("is written the way the app reads it", () => {
    for (const done of [false, true]) {
      const { tasks } = parseDocument("w", notePath, noteFile({ text: "Call Mum", date, done }), { hash: "h", mtimeMs: 0, size: 0 });
      expect(tasks[0]).toMatchObject({ description: "Call Mum", completed: done, due: "2027-01-03" });
      expect(tasks).toHaveLength(3);
    }
  });

  it("is listed with its line number until it is ticked", () => {
    expect(openTasks(noteFile({ text: "Call Mum", date, done: false })).split("\n")[0]).toBe("Notes/To do.md:3:- [ ] Call Mum @due(2027-01-03)");
    expect(openTasks(noteFile({ text: "Call Mum", date, done: true }))).not.toContain("Call Mum");
  });
});

describe("downloads", () => {
  it("start from the site's own address and name the files the release workflow builds", () => {
    const links = systems.flatMap(({ main, other }) => [main, other]);
    expect(links.map(({ file }) => file.replace(site.version, "X"))).toEqual([
      "takenotes-X-win-x64.exe", "takenotes-X-win-x64.zip", "takenotes-X-mac-arm64.dmg", "takenotes-X-mac-x64.dmg", "takenotes-X-linux-amd64.deb", "takenotes-X-linux-x86_64.AppImage",
    ]);
    for (const { href } of links) expect(hosting.redirects.some(({ source }) => source === href), href).toBe(true);
  });

  it("go straight to a file of one release, never to a GitHub page", () => {
    for (const { destination, permanent } of hosting.redirects) {
      expect(destination).toMatch(new RegExp(`^https://github\\.com/utsavjosh1/takenotes/releases/download/v${site.version.replaceAll(".", "\\.")}/[\\w.-]+$`));
      expect(permanent).toBe(false);
    }
  });

  it("suggest the right system, and nothing on phones and tablets", () => {
    expect(detectSystem("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(detectSystem("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("mac");
    expect(detectSystem("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBeNull();
    expect(detectSystem("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
    expect(detectSystem("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBeNull();
    expect(detectSystem("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBeNull();
    expect(detectSystem("")).toBeNull();
  });
});
