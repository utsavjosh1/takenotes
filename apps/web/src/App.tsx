import { IconButton } from "@takenotes/ui/dom";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./components/Icon";
import { AppPreview } from "./components/AppPreview";
import { Blog, BlogArticle, BlogNotFound } from "./components/Blog";
import { Week } from "./components/Week";
import { ThemeToggle } from "./components/ThemeToggle";
import { dayName, isoDate, nextDays, noteFile, notePath, openTasks, SAMPLE_TEXT, type Line } from "./line";
import { findPost } from "./blog-content";
import { pageFromHash, useLocationHash } from "./navigation";
import { detectSystem, forCoders, limits, navigation, site, systems, type SystemId } from "./site-content";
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

function Hero({ system, started, onDownload, children }: DownloadState & { children: ReactNode }) {
  const mine = isSystem(system);
  return <section className="hero" aria-labelledby="hero-title">
    <div className="container">
      <div className="hero-words">
        <h1 id="hero-title">Write one line and it lands on the right day</h1>
        <div>
          <p className="lead">takenotes keeps your notes, tasks and calendar together, on your own computer. It’s free and there’s no account.</p>
          {mine ? <a className="tn-button tn-button--primary tn-button--lg" href={mine.main.href} onClick={() => onDownload(mine.id)}>{mine.main.label}</a>
            : <a className="tn-button tn-button--primary tn-button--lg" href="#download">See the downloads</a>}
          <p role="status">{mine && started === mine.id ? <>Your download is starting. <a href="#download">What to do next</a></>
            : mine?.id === "mac" ? <>For Apple chips. <a href="#download">Older Mac, Windows or Linux?</a></>
            : <>For <a href="#download">Windows, Mac and Linux</a>.</>}</p>
        </div>
      </div>
      {children}
    </div>
  </section>;
}

function Places({ line, onDone }: { line: Line; onDone: (done: boolean) => void }) {
  const day = dayName(line.date);
  const tick = <label className="tick"><input type="checkbox" checked={line.done} onChange={(event) => onDone(event.target.checked)} /><span>{line.text}</span></label>;
  return <section className="places container" aria-labelledby="places-title">
    <h2 id="places-title">Tick it in one place and it’s ticked in the other</h2>
    <div className="places-pair">
      <div><h3>In your note</h3><p>Write it wherever it belongs, next to whatever it’s about.</p>{tick}</div>
      <div><h3>On {day}</h3><p>{isoDate(line.date) === isoDate(new Date()) ? "The Today page shows it" : `When ${day} comes, the Today page shows it`} with everything else for that day.</p>{tick}</div>
    </div>
  </section>;
}

function RealApp() {
  return <section className="real container" id="features" aria-labelledby="features-title">
    <h2 id="features-title">Here’s the app</h2>
    <div id="preview"><AppPreview /></div>
    <p className="real-search">Lost something? Type any word you remember and it lists every note that has it.</p>
  </section>;
}

function ForCoders({ line }: { line: Line }) {
  const file = noteFile(line);
  return <section className="coders" id="code" aria-labelledby="code-title">
    <div className="container">
      <h2 id="code-title">For coders: your line is text in a .md file</h2>
      <div className="coders-files">
        <figure><figcaption>{notePath}</figcaption><pre>{file.split("\n").map((row, i) => <span key={i} className={i === 2 ? "mine" : undefined}>{row}{"\n"}</span>)}</pre></figure>
        <figure><figcaption>Open tasks, from a terminal</figcaption><pre><b>$ grep -rn &quot;\[ \]&quot; Notes</b>{"\n"}{openTasks(file)}</pre></figure>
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
    <ul className="systems">{systems.map(({ id, name, needs, main, other }) => <li key={id}>
      <h3>{name}</h3>
      <p>{needs}<br /><a href={other.href} onClick={() => onDownload(id)}>{other.label}</a></p>
      <a className={`tn-button tn-button--lg${id === (system ?? "windows") ? " tn-button--primary" : ""}`} href={main.href} onClick={() => onDownload(id)}>{main.label}</a>
    </li>)}</ul>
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
  const [days] = useState(() => nextDays(new Date()));
  const [typed, setTyped] = useState("");
  const [date, setDate] = useState(days[1]!);
  const [done, setDone] = useState(false);
  const line: Line = { text: typed.trim() || SAMPLE_TEXT, date, done };
  const state = { system, started, onDownload: setStarted };
  return <><Hero {...state}><Week line={line} typed={typed} days={days} onType={setTyped} onDay={setDate} onDone={setDone} /></Hero>
    <Places line={line} onDone={setDone} /><RealApp /><ForCoders line={line} /><Download {...state} /></>;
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
    document.title = currentPage.kind === "home" ? "takenotes: notes, tasks and a calendar on your own computer" : currentPage.kind === "blog" ? "Blog | takenotes" : article ? `${article.title} | takenotes` : "Page not found | takenotes";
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
