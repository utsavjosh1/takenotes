import { blogPosts, type BlogPost } from "../blog-content";
import { postHref } from "../navigation";

export function Blog() {
  return <div className="blog container">
    <h1>Blog</h1>
    <ul>{blogPosts.map((post) => <li key={post.slug}>
      <h2><a href={postHref(post.slug)}>{post.title}</a></h2>
      <p>{post.excerpt}</p>
    </li>)}</ul>
  </div>;
}

export function BlogArticle({ post }: { post: BlogPost }) {
  return <article className="article container">
    <nav aria-label="Breadcrumb"><a href="/blog">All posts</a></nav>
    <h1>{post.title}</h1>
    <p className="lead">{post.excerpt}</p>
    {post.sections.map((section, index) => <section key={section.heading}>
      <h2 id={`part-${index + 1}`}>{section.heading}</h2>
      {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
    </section>)}
  </article>;
}

export function NotFound() {
  return <section className="article container"><h1>There’s no page at this address</h1><p className="lead">The link may be cut off, or the page was moved.</p><p><a href="/">Go to the home page</a> or <a href="/blog">see all posts</a>.</p></section>;
}
