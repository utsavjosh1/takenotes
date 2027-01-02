import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { App } from "./App";
import { canonical, pageFromPath, pages, type Page } from "./navigation";
import { site, systems } from "./site-content";

/** The picture shown when a page is shared. It is in apps/web/static. */
const cover = `${site.origin}/cover.png`;

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const meta = (kind: "name" | "property", key: string, content: string) => `<meta ${kind}="${key}" content="${escape(content)}" />`;

/** What the page is about, for search engines. Facts only: no ratings, no invented dates. */
export function structuredData(page: Page): object | null {
  const author = { "@type": "Person", name: site.author.name, url: site.author.href };
  const website = { "@type": "WebSite", "@id": `${site.origin}/#website`, name: site.name, url: `${site.origin}/`, inLanguage: "en" };
  if (page.kind === "home") return {
    "@context": "https://schema.org",
    "@graph": [website, {
      "@type": "SoftwareApplication", name: site.name, url: `${site.origin}/`, description: page.description,
      applicationCategory: "ProductivityApplication", operatingSystem: systems.map(({ name }) => name === "Mac" ? "macOS" : name === "Windows" ? "Windows 11" : name).join(", "),
      softwareVersion: site.version, downloadUrl: `${site.origin}/#download`, license: "https://opensource.org/license/mit",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, author,
    }],
  };
  if (page.kind !== "post") return null;
  const crumbs = [["takenotes", `${site.origin}/`], ["Blog", `${site.origin}/blog`], [page.post.title, canonical(page)]];
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "BlogPosting", headline: page.post.title, description: page.description, url: canonical(page), mainEntityOfPage: canonical(page), image: cover, inLanguage: "en", author, isPartOf: website },
      { "@type": "BreadcrumbList", itemListElement: crumbs.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) },
    ],
  };
}

function head(page: Page): string {
  const data = structuredData(page);
  const found = page.kind !== "not-found";
  return [
    `<title>${escape(page.title)}</title>`,
    meta("name", "description", page.description),
    found ? `<link rel="canonical" href="${canonical(page)}" />` : meta("name", "robots", "noindex"),
    ...(found ? [
      meta("property", "og:site_name", site.name),
      meta("property", "og:type", page.kind === "post" ? "article" : "website"),
      meta("property", "og:url", canonical(page)),
      meta("property", "og:title", page.title),
      meta("property", "og:description", page.description),
      meta("property", "og:image", cover),
      meta("property", "og:image:width", "1200"),
      meta("property", "og:image:height", "630"),
      meta("property", "og:image:alt", "The takenotes app with a note open, beside the words: notes, tasks and your calendar in one app."),
      meta("name", "twitter:card", "summary_large_image"),
    ] : []),
    data ? `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>` : "",
  ].filter(Boolean).join("\n    ");
}

export type BuiltFile = { file: string; head: string; body: string };

export const builtPages = (): BuiltFile[] => [...pages, pageFromPath("/404")].map((page) => ({
  file: page.path === "/" ? "index.html" : `${page.path.slice(1)}.html`,
  head: head(page),
  body: renderToString(<StrictMode><App page={page} /></StrictMode>),
}));

export const sitemap = (): string => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((page) => `  <url><loc>${canonical(page)}</loc></url>`).join("\n")}
</urlset>
`;

export const robots = (): string => `User-agent: *
Allow: /
Disallow: /download/

Sitemap: ${site.origin}/sitemap.xml
`;
