import { blogPosts, findPost, type BlogPost } from "./blog-content";
import { site } from "./site-content";

export type Page = { path: string; title: string; description: string } & ({ kind: "home" } | { kind: "blog" } | { kind: "post"; post: BlogPost } | { kind: "not-found" });

export const postHref = (slug: string): string => `/blog/${slug}`;

const home: Page = {
  kind: "home", path: "/", title: "takenotes: notes, tasks and a calendar on your computer",
  description: "A free notes app for Windows, Mac and Linux. Give a task a date and it shows up on that day. Your notes are files in a folder you choose, with no account.",
};
const blog: Page = { kind: "blog", path: "/blog", title: "Blog | takenotes", description: "How takenotes stores your notes, what changed in the last version, and how to use it with Linux folders on Windows." };
const notFound: Page = { kind: "not-found", path: "/404", title: "Page not found | takenotes", description: "There is no page at this address." };
const postPage = (post: BlogPost): Page => ({ kind: "post", post, path: postHref(post.slug), title: `${post.title} | takenotes`, description: post.excerpt });

/** Every page that is built as its own file and listed in the sitemap. */
export const pages: readonly Page[] = [home, blog, ...blogPosts.map(postPage)];

export function pageFromPath(path: string): Page {
  const clean = path.replace(/\/+$/, "") || "/";
  return pages.find((page) => page.path === clean) ?? notFound;
}

/** Addresses used to look like /#/blog/name?section=2. Where such a link goes now, or null. */
export function movedAddress(hash: string): string | null {
  const match = /^#\/blog(?:\/([a-z0-9-]+))?\/?(?:\?section=([1-9]\d{0,2}))?$/.exec(hash);
  if (!match) return null;
  const [, slug, section] = match;
  if (!slug) return "/blog";
  return postHref(slug) + (section && findPost(slug) ? `#part-${section}` : "");
}

export const canonical = (page: Page): string => site.origin + page.path;
