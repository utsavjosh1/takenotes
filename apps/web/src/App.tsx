import { IconButton } from "@takenotes/ui/dom";
import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./components/Icon";
import { AppPicture, Compare } from "./components/AppPreview";
import { Blog, BlogArticle, BlogNotFound } from "./components/Blog";
import { ThemeToggle } from "./components/ThemeToggle";
import { findPost } from "./blog-content";
import { pageFromHash, useLocationHash } from "./navigation";
import { detectSystem, everyday, forCoders, limits, navigation, openTasks, pictures, site, systems, type SystemId } from "./site-content";
import "./App.css";
import "./blog.css";

type DownloadState = { system: SystemId | null; started: SystemId | null; onDownload: (id: SystemId) => void };

function Brand() {
  return <a className="brand" href="#top" aria-label="takenotes home"><img src="/takenotes-symbol-paper.svg" alt="" width="26" height="26" /><span>takenotes</span></a>;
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

const isSystem = (id: SystemId | null) => systems.find((s) => s.id === id);

function Hero({ system, started, onDownload }: DownloadState) {
  const mine = isSystem(system);
  return <section className="hero" aria-labelledby="hero-title">
    <div className="container">
      <div className="hero-words">
        <h1 id="hero-title">Notes that stay on your own computer</h1>
        <div>
          <p className="lead">Write things down, tick off tasks and plan your week. It’s free, and you don’t need an account.</p>
          <div className="hero-actions">
            {mine ? <a className="tn-button tn-button--primary tn-button--lg" href={mine.main.href} onClick={() => onDownload(mine.id)}>{mine.main.label}</a>
              : <a className="tn-button tn-button--primary tn-button--lg" href="#download">See the downloads</a>}
            <p role="status">{mine && started === mine.id ? <>Your download is starting. <a href="#download">What to do next</a></>
              : mine ? <>For {mine.needs}. <a href="#download">Another computer?</a></> : "For Windows, Mac and Linux computers."}</p>
          </div>
        </div>
      </div>
      <div id="preview"><Compare /></div>
    </div>
  </section>;
}

function Everyday() {
  return <section className="everyday container" id="features" aria-labelledby="features-title">
    <h2 id="features-title">Good for shopping lists, school, work and the garden</h2>
    {everyday.map(({ id, title, text }) => <figure key={id} className={`shot shot--${id}`}>
      <figcaption><h3>{title}</h3><p>{text}</p></figcaption>
      <AppPicture picture={pictures[id]} />
    </figure>)}
  </section>;
}

function ForCoders() {
  return <section className="coders" id="code" aria-labelledby="code-title">
    <div className="container">
      <div className="coders-top">
        <h2 id="code-title">If you write code, it’s a folder of .md files</h2>
        <figure><figcaption>Open tasks, from a terminal</figcaption><pre><b>$ grep -rn &quot;\[ \]&quot; Notes/Projects</b>{"\n"}{openTasks}</pre></figure>
      </div>
      <dl>{forCoders.map(({ title, text }) => <div key={title}><dt>{title}</dt><dd>{text.split("`").map((part, i) => i % 2 ? <code key={i}>{part}</code> : part)}</dd></div>)}</dl>
      <p className="coders-links"><a href={site.repository}>Read the source</a> (MIT license)</p>
    </div>
  </section>;
}

function Download({ system, started, onDownload }: DownloadState) {
  const next = isSystem(started ?? system) ?? systems[0]!;
  return <section id="download" className="download container" aria-labelledby="download-title">
    <h2 id="download-title">Download takenotes {site.version}</h2>
    <div className="systems">{systems.map(({ id, name, needs, main, other }) => <div key={id} className="system">
      <h3>{name}</h3>
      <p>{needs}</p>
      <a className={`tn-button tn-button--lg${id === (system ?? "windows") ? " tn-button--primary" : ""}`} href={main.href} onClick={() => onDownload(id)}>{main.label}</a>
      <a href={other.href} onClick={() => onDownload(id)}>{other.label}</a>
    </div>)}</div>
    <div className="after">
      <div role="status"><h3>{started ? `Your download is starting. Next, on ${next.name}` : `After the download, on ${next.name}`}</h3>
        <ol>{next.steps.map((step) => <li key={step}>{step}</li>)}</ol></div>
      <div><h3>Before you start</h3>{limits.map((text) => <p key={text}>{text}</p>)}
        <p>If something breaks, <a href={site.issues}>tell us about it</a>. To check a file, compare it with the <a href="/download/checksums">checksums</a>.</p></div>
    </div>
  </section>;
}

function Home() {
  const [system] = useState(() => detectSystem(navigator.userAgent, navigator.maxTouchPoints));
  const [started, setStarted] = useState<SystemId | null>(null);
  const state = { system, started, onDownload: setStarted };
  return <><Hero {...state} /><Everyday /><ForCoders /><Download {...state} /></>;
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
    document.title = currentPage.kind === "home" ? "takenotes: notes that stay on your own computer" : currentPage.kind === "blog" ? "Blog | takenotes" : article ? `${article.title} | takenotes` : "Page not found | takenotes";
    document.querySelector('meta[name="description"]')?.setAttribute("content", article?.excerpt ?? (currentPage.kind === "home" ? "A free notes app for Windows, Mac and Linux, with tasks and a calendar. Your notes are ordinary files in a folder on your computer. No account." : "How takenotes works and why it is built the way it is."));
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
