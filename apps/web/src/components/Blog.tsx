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
    <a href="#/blog">All posts</a>
    <h1>{post.title}</h1>
    <p className="lead">{post.excerpt}</p>
    {post.sections.map((section, index) => <section key={section.heading}>
      <h2 id={`article-section-${index + 1}`} tabIndex={-1}><a href={`${postHref(post.slug)}?section=${index + 1}`}>{section.heading}</a></h2>
      {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
    </section>)}
  </article>;
}

export function BlogNotFound() {
  return <section className="article container"><h1>There’s no post at this address</h1><p>The link may be cut off, or the post was removed. <a href="#/blog">See all posts</a></p></section>;
}
