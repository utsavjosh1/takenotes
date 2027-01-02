import { IconButton } from "@takenotes/ui/dom";
import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./components/Icon";
import { AppPreview } from "./components/AppPreview";
import { Blog, BlogArticle, BlogNotFound } from "./components/Blog";
import { ThemeToggle } from "./components/ThemeToggle";
import { findPost } from "./blog-content";
import { pageFromHash, useLocationHash } from "./navigation";
import { downloads, features, limits, navigation, sampleFile, site } from "./site-content";
import { useSiteTheme } from "./theme";
import "./App.css";
import "./blog.css";

function Brand() {
  return <a className="brand" href="#top" aria-label="takenotes home"><img src="/takenotes-symbol-violet.svg" alt="" width="26" height="26" /><span>takenotes</span></a>;
}

function Header({ blogActive }: { blogActive: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const current = (href: string) => href === "#/blog" && blogActive ? "page" : undefined;
  return <header className="site-header" onKeyDown={(event) => {
    if (event.key === "Escape" && menuOpen) { setMenuOpen(false); toggle.current?.focus(); }
  }}>
    <div className="header-inner container">
      <Brand />
      <nav className="desktop-nav" aria-label="Main navigation">{navigation.map((item) => <a key={item.href} href={item.href} aria-current={current(item.href)}>{item.label}</a>)}<a href={site.repository}>GitHub</a></nav>
      <div className="header-actions"><ThemeToggle /><IconButton ref={toggle} className="menu-toggle" aria-expanded={menuOpen} aria-controls="mobile-navigation" label={menuOpen ? "Close navigation" : "Open navigation"} onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? "close" : "menu"} /></IconButton></div>
    </div>
    <nav id="mobile-navigation" className="mobile-nav container" aria-label="Mobile navigation" hidden={!menuOpen}>{navigation.map((item) => <a key={item.href} href={item.href} aria-current={current(item.href)} onClick={() => { setMenuOpen(false); toggle.current?.focus(); }}>{item.label}</a>)}<a href={site.repository}>GitHub</a></nav>
  </header>;
}

function Hero() {
  return <section className="hero container" aria-labelledby="hero-title">
    <h1 id="hero-title">A notes app for a folder of plain text files</h1>
    <p className="lead">Open a folder in takenotes and you can write in it, see what’s due today and plan your week. Every note stays a .md file that any text editor can open.</p>
    <div className="hero-actions"><a className="tn-button tn-button--primary tn-button--lg" href="#download">Download</a><span>Free and open source. Built for Windows 11 first, with Mac and Linux builds.</span></div>
    <div id="preview" className="preview-stage"><AppPreview /></div>
  </section>;
}

function OnDisk() {
  return <section className="on-disk container" aria-labelledby="on-disk-title">
    <div>
      <h2 id="on-disk-title">The same note, on disk</h2>
      <p>This is the Kitchen garden note from the picture above, as a text editor shows it. The dates and links are typed text.</p>
      <p>takenotes reads files like this one to fill Today and the calendar. When you tick a task, it changes that line in the file.</p>
      <p>There’s no account and no database. If you uninstall takenotes, the folder stays as it is.</p>
    </div>
    <figure><figcaption>{sampleFile.path}</figcaption><pre>{sampleFile.text}</pre></figure>
  </section>;
}

function Features() {
  const theme = useSiteTheme();
  return <section className="features container" id="features" aria-labelledby="features-title">
    <h2 id="features-title">What it does</h2>
    <div className="feature-list">{features.map(({ title, text, picture }) => <div key={title} className="feature">
      <h3>{title}</h3>
      <p>{text.split("`").map((part, i) => i % 2 ? <code key={i}>{part}</code> : part)}</p>
      {picture && <img src={picture.src[theme]} width={picture.width} height={picture.height} alt={picture.alt} loading="lazy" decoding="async" />}
    </div>)}</div>
  </section>;
}

function Limits() {
  return <section className="limits container" id="limits" aria-labelledby="limits-title">
    <h2 id="limits-title">What it doesn’t do yet</h2>
    <dl>{limits.map(({ title, text }) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
  </section>;
}

function Download() {
  return <section id="download" className="download container" aria-labelledby="download-title">
    <div>
      <h2 id="download-title">Download version {site.version}</h2>
      <p>The files are on GitHub. Pick the one for your computer.</p>
      <a className="tn-button tn-button--primary tn-button--lg" href={site.releases}>Open the download page</a>
      <p>The installers aren’t signed, so your computer will warn you. On Windows, choose “More info”, then “Run anyway”. On a Mac, allow the app in System Settings, under Privacy & Security.</p>
      <p>This is an early version. Back up your notes before you try it on them. If something breaks, <a href={site.issues}>report it on GitHub</a>.</p>
    </div>
    <table><thead><tr><th scope="col">Your computer</th><th scope="col">File</th></tr></thead><tbody>{downloads.map(({ system, file }) => <tr key={file}><th scope="row">{system}</th><td><code>{file}</code></td></tr>)}</tbody></table>
  </section>;
}

function Home() {
  return <><Hero /><OnDisk /><Features /><Limits /><Download /></>;
}

function Footer() {
  return <footer className="site-footer container">
    <p>Made by <a href={site.author.href}>{site.author.name}</a>. The code is under the MIT license.</p>
    <nav aria-label="Footer navigation"><a href={site.repository}>GitHub</a><a href={`${site.repository}/blob/main/CONTRIBUTING.md`}>Contribute</a><a href={site.issues}>Report a problem</a><a href="#/blog">Blog</a></nav>
  </footer>;
}

export function App() {
  const hash = useLocationHash();
  const page = pageFromHash(hash);
  const post = page.kind === "post" ? findPost(page.slug) : undefined;
  const previousHash = useRef<string | null>(null);

  useLayoutEffect(() => {
    const currentPage = pageFromHash(hash);
    const article = currentPage.kind === "post" ? findPost(currentPage.slug) : undefined;
    document.title = currentPage.kind === "home" ? "takenotes: a notes app for a folder of plain text files" : currentPage.kind === "blog" ? "Blog | takenotes" : article ? `${article.title} | takenotes` : "Page not found | takenotes";
    document.querySelector('meta[name="description"]')?.setAttribute("content", article?.excerpt ?? (currentPage.kind === "home" ? "A free, open source notes app for Windows, Mac and Linux. Notes stay .md files in a folder on your computer, with tasks and a calendar read from them." : "How takenotes works and why it is built the way it is."));
    const initial = previousHash.current === null;
    previousHash.current = hash;
    if (initial && !hash) return;
    const id = currentPage.kind === "home" ? hash.slice(1) || "top" : currentPage.kind === "post" && currentPage.section ? `article-section-${currentPage.section}` : "main-content";
    // Run after native fragment navigation so it cannot clear our focus/scroll.
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(id) ?? document.getElementById("main-content");
      if (target) {
        target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true });
        target.scrollIntoView({ behavior: "instant", block: "start" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [hash]);

  return <><a href="#main-content" className="skip-link" onClick={(event) => {
    event.preventDefault();
    const main = document.getElementById("main-content");
    main?.focus({ preventScroll: true });
    main?.scrollIntoView({ behavior: "instant" });
  }}>Skip to content</a><div id="top" /><Header blogActive={page.kind !== "home"} /><main id="main-content" tabIndex={-1}>
    {page.kind === "home" ? <Home /> : page.kind === "blog" ? <Blog /> : post ? <BlogArticle key={post.slug} post={post} /> : <BlogNotFound />}
  </main><Footer /></>;
}
