import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { blogPosts, findPost } from "../../apps/web/src/blog-content";
import { Blog, BlogArticle, NotFound } from "../../apps/web/src/components/Blog";
import { movedAddress, pageFromPath, pages, postHref } from "../../apps/web/src/navigation";
import { builtPages, sitemap, structuredData } from "../../apps/web/src/prerender";
import { detectSystem, forCoders, questions, sampleFile, site, systems } from "../../apps/web/src/site-content";
import hosting from "../../apps/web/vercel.json";
import { parseDocument } from "../../packages/core/src/index/document";
import { parseTheme, resolveTheme } from "../../apps/web/src/theme";

describe("web addresses", () => {
  it("finds every page, with or without a slash at the end", () => {
    for (const page of pages) {
      expect(pageFromPath(page.path)).toBe(page);
      expect(pageFromPath(`${page.path}/`)).toBe(page);
    }
    for (const path of ["/other", "/blog/missing-story", "/blog/a/b", "/404"]) expect(pageFromPath(path).kind).toBe("not-found");
  });

  it("sends the old blog addresses to the new pages, and leaves other links alone", () => {
    expect(movedAddress("#/blog")).toBe("/blog");
    expect(movedAddress("#/blog/")).toBe("/blog");
    for (const { slug } of blogPosts) {
      expect(movedAddress(`#/blog/${slug}`)).toBe(postHref(slug));
      expect(movedAddress(`#/blog/${slug}?section=2`)).toBe(`${postHref(slug)}#part-2`);
    }
    for (const hash of ["", "#download", "#/other", "#/blog/a/b", "#/blog/%E0%A4%A", "#/blog//example.com", "#/blog/a?section=0"]) expect(movedAddress(hash), hash).toBeNull();
  });
});

describe("the built pages", () => {
  const files = builtPages();
  const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length;

  it("have their own title, description and address", () => {
    for (const part of [/<title>.*<\/title>/, /name="description" content="[^"]*"/]) expect(new Set(files.map(({ head }) => head.match(part)![0])).size).toBe(files.length);
    for (const page of pages) {
      const { head } = files.find(({ file }) => file === (page.path === "/" ? "index.html" : `${page.path.slice(1)}.html`))!;
      expect(head).toContain(`<link rel="canonical" href="${site.origin}${page.path}" />`);
      expect(page.title.length, page.title).toBeLessThanOrEqual(60);
      expect(page.description.length, page.description).toBeLessThanOrEqual(160);
      for (const tag of ["og:title", "og:description", "og:url", "og:image", "twitter:card"]) expect(head).toContain(`"${tag}"`);
    }
  });

  it("have one main heading each, and no skipped heading levels", () => {
    for (const { file, body } of files) {
      const levels = [...body.matchAll(/<h([1-6])[ >]/g)].map((m) => Number(m[1]));
      expect(levels.filter((level) => level === 1), file).toHaveLength(1);
      levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0), file).toBeLessThanOrEqual(1));
    }
  });

  it("link only to pages, files and parts that exist", () => {
    for (const { file, body } of files) for (const [, href] of body.matchAll(/href="([^"]*)"/g)) {
      if (href!.startsWith("https://github.com/utsavjosh1") || hosting.redirects.some(({ source }) => source === href)) continue;
      if (/^\/[\w-]+\.svg$/.test(href!)) { expect(existsSync(new URL(`../../public${href}`, import.meta.url)), href).toBe(true); continue; }
      const [path, part] = href!.split("#");
      const target = path ? files.find((f) => `/${f.file}`.replace(/(index)?\.html$/, "") === path) : files.find((f) => f.file === file);
      expect(target, `${file}: ${href}`).toBeDefined();
      if (part) expect(target!.body, `${file}: ${href}`).toContain(`id="${part}"`);
    }
  });

  it("keep a missing page out of search engines", () => {
    const { head } = files.find(({ file }) => file === "404.html")!;
    expect(head).toContain('name="robots" content="noindex"');
    expect(head).not.toContain("canonical");
    expect(count(sitemap(), /<loc>/g)).toBe(pages.length);
    expect(sitemap()).not.toContain("404");
  });

  it("describe the app with facts only", () => {
    const app = (structuredData(pages[0]!) as { "@graph": Record<string, unknown>[] })["@graph"][1]!;
    expect(app).toMatchObject({ "@type": "SoftwareApplication", softwareVersion: site.version, offers: { price: "0" } });
    expect(JSON.stringify(pages.map(structuredData))).not.toMatch(/aggregateRating|"review|datePublished/i);
  });
});

describe("hosting rules", () => {
  const rule = (source: string, key: string) => hosting.headers.find((h) => h.source === source)!.headers.find((h) => h.key === key)!.value;

  it("allow the one script inside the page, by its exact text", () => {
    const script = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(new URL("../../apps/web/index.html", import.meta.url), "utf8"))![1]!.replaceAll("\r\n", "\n"); // a browser reads every line end as \n
    const hash = createHash("sha256").update(script).digest("base64");
    const policy = rule("/(.*)", "Content-Security-Policy");
    expect(policy, "index.html changed: put this hash in apps/web/vercel.json").toContain(`'sha256-${hash}'`);
    expect(policy).not.toMatch(/unsafe|\*/);
  });

  it("let browsers keep only files whose name changes with their content", () => {
    expect(rule("/assets/(.*)", "Cache-Control")).toContain("immutable");
    expect(hosting.headers.filter((h) => h.headers.some(({ key }) => key === "Cache-Control"))).toHaveLength(1);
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
      expect(pageFromPath(postHref(post.slug))).toMatchObject({ kind: "post", post });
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
      expect(html).toContain('href="/blog"');
      expect((html.match(/<h1[ >]/g) ?? []).length).toBe(1);
      post.sections.forEach((_, index) => {
        expect(html).toContain(`id="part-${index + 1}"`);
      });
    }
  });

  it("offers a recovery path for missing stories", () => {
    const html = renderToStaticMarkup(createElement(NotFound));
    expect(html).toContain('href="/blog"');
    expect(html).toContain("see all posts");
  });
});

describe("website wording", () => {
  const words = [
    JSON.stringify([forCoders, questions, blogPosts, systems]),
    ...builtPages().flatMap(({ head, body }) => [head, body]),
    readFileSync(new URL("../../apps/web/src/App.tsx", import.meta.url), "utf8"),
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

describe("the note shown as a file", () => {
  it("is written the way the app reads it", () => {
    const { tasks } = parseDocument("w", sampleFile.path, sampleFile.text, { hash: "h", mtimeMs: 0, size: 0 });
    expect(tasks.map(({ description, completed, due }) => [description, completed, due])).toMatchObject([
      ["Measure the beds", true, "2026-12-30"], ["Order tomato and basil seeds", false, "2027-01-02"], ["Mend the cold frame", false, undefined], ["Turn the compost", false, "2027-01-04"],
    ]);
    expect(tasks[2]!.scheduled).toBe("2027-01-02T16:00");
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
