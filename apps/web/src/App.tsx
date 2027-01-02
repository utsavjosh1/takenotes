import { IconButton } from "@takenotes/ui/dom";
import { useRef, useState, useSyncExternalStore } from "react";
import { AppPicture, AppPreview } from "./components/AppPreview";
import { Blog, BlogArticle, NotFound } from "./components/Blog";
import { Icon } from "./components/Icon";
import { ThemeToggle } from "./components/ThemeToggle";
import type { Page } from "./navigation";
import { details } from "./pictures";
import { detectSystem, forCoders, navigation, questions, sampleFile, site, systems, type SystemId } from "./site-content";

type DownloadState = { system: SystemId | null; started: SystemId | null; onDownload: (id: SystemId) => void };
const findSystem = (id: SystemId | null) => systems.find((s) => s.id === id);

function Header({ page }: { page: Page }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const links = navigation.map((item) => <a key={item.href} href={item.href} aria-current={item.href === page.path ? "page" : undefined} onClick={() => setMenuOpen(false)}>{item.label}</a>);
  return <header className="site-header" onKeyDown={(event) => {
    if (event.key === "Escape" && menuOpen) { setMenuOpen(false); toggle.current?.focus(); }
  }}>
    <div className="header-inner container">
      <a className="brand" href="/"><img src="/takenotes-symbol-violet.svg" alt="" width="26" height="24" />takenotes</a>
      <nav className="desktop-nav" aria-label="Main">{links}</nav>
      <div className="header-actions"><ThemeToggle /><a className="tn-button header-download" href="/#download">Download</a>
        <IconButton ref={toggle} className="menu-toggle" aria-expanded={menuOpen} aria-controls="mobile-navigation" label={menuOpen ? "Close menu" : "Open menu"} onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? "close" : "menu"} /></IconButton></div>
    </div>
    <nav id="mobile-navigation" className="mobile-nav container" aria-label="Main, small screen" hidden={!menuOpen}>{links}<a href="/#download" onClick={() => setMenuOpen(false)}>Download</a></nav>
  </header>;
}

function Hero({ system, started, onDownload }: DownloadState) {
  const mine = findSystem(system);
  return <section className="hero container" aria-labelledby="hero-title">
    <h1 id="hero-title">Notes, tasks and your calendar in one app</h1>
    <p className="lead">Give a task a date and it shows up on that day. Your notes stay in a folder on your own computer. It’s free, with no account.</p>
    <a className="tn-button tn-button--primary tn-button--lg" href={mine?.main.href ?? "#download"} onClick={() => mine && onDownload(mine.id)}>{mine?.main.label ?? "Download takenotes"}</a>
    <p className="hero-note" role="status">{mine && started === mine.id ? <>Your download should start now. <a href="#download">What to do next</a></>
      : mine?.id === "mac" ? <>For Apple chips. <a href="#download">Older Mac, Windows or Linux</a></>
      : mine ? <>Also for <a href="#download">{systems.filter((s) => s !== mine).map((s) => s.name).join(" and ")}</a></>
      : <>For Windows, Mac and Linux</>}</p>
    <AppPreview />
  </section>;
}

function Features() {
  return <div id="features" className="features container">
    <section className="split" aria-labelledby="tasks-title">
      <div><h2 id="tasks-title">Write a task where you think of it</h2>
        <p>Put a date on any task, in any note. On that day it’s on the Today page, beside the name of its note. Tick it there and it’s ticked in the note too.</p></div>
      <div className="pair">
        <figure className="shot shot--note"><AppPicture picture={details.noteTasks} /><figcaption>In the note</figcaption></figure>
        <figure className="shot"><AppPicture picture={details.today} /><figcaption>On the day</figcaption></figure>
      </div>
    </section>
    <section className="wide" aria-labelledby="week-title">
      <h2 id="week-title">Plan the week around it</h2>
      <p>Events and tasks share one calendar. Drag a task onto an hour to plan it for then.</p>
      <div className="shot"><AppPicture picture={details.week} /></div>
    </section>
    <div className="two">
      <section aria-labelledby="search-title"><h2 id="search-title">Find a note by any word in it</h2><p>Type a word you remember. Every note that has it is listed, with the line it’s in.</p><div className="shot shot--panel"><AppPicture picture={details.search} /></div></section>
      <section aria-labelledby="links-title"><h2 id="links-title">Link one note to another</h2><p>Keep notes that belong together a click apart. The panel beside a note lists everything that links to it.</p><div className="shot shot--panel"><AppPicture picture={details.links} /></div></section>
    </div>
    <section className="split" aria-labelledby="files-title">
      <div><h2 id="files-title">Your notes are ordinary files</h2>
        <p>Each note is a text file in a folder you choose. This is the garden note from the first picture, as a plain text editor shows it.</p></div>
      <figure className="file"><figcaption>{sampleFile.path}</figcaption><pre>{sampleFile.text.split(/(@\w+\([^)]*\))/).map((part, i) => i % 2 ? <span key={i}>{part}</span> : part)}</pre></figure>
    </section>
  </div>;
}

function ForCoders() {
  return <section className="coders" id="code" aria-labelledby="code-title">
    <div className="container">
      <h2 id="code-title">If you write code</h2>
      <dl>{forCoders.map(({ title, text }) => <div key={title}><dt>{title}</dt><dd>{text.split("`").map((part, i) => i % 2 ? <kbd key={i}>{part}</kbd> : part)}</dd></div>)}</dl>
      <a href={site.repository}>Read the source on GitHub</a>
    </div>
  </section>;
}

function Download({ system, started, onDownload }: DownloadState) {
  const next = findSystem(started ?? system) ?? systems[0]!;
  return <section id="download" className="download container" aria-labelledby="download-title">
    <div><h2 id="download-title">Download takenotes</h2>
      <p>Version {site.version}, for free.</p>
      <div className="steps" role="status"><h3>{started ? `Your ${next.name} download should start now` : `After the download, on ${next.name}`}</h3>
        <ol>{next.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        {started && <p>Nothing happened? <a href={next.main.href}>Try the download again</a>.</p>}</div></div>
    <ul className="systems">{systems.map(({ id, name, needs, main, other }) => <li key={id}>
      <div><h3>{name}</h3><p>{needs}</p></div>
      <div className="system-links"><a className={`tn-button tn-button--lg${id === system ? " tn-button--primary" : ""}`} href={main.href} onClick={() => onDownload(id)}>{main.label}</a>
        <a href={other.href} onClick={() => onDownload(id)}>{other.label}</a></div>
    </li>)}
    </ul>
  </section>;
}

function Questions() {
  return <section id="questions" className="questions container" aria-labelledby="questions-title">
    <h2 id="questions-title">Good to know</h2>
    <dl>{questions.map(({ question, answer }) => <div key={question}><dt>{question}</dt><dd>{answer}</dd></div>)}</dl>
  </section>;
}

const never = () => () => {};
/** Null in the built HTML: one page is sent to every computer. */
const useSystem = () => useSyncExternalStore(never, () => detectSystem(navigator.userAgent, navigator.maxTouchPoints), () => null);

function Home() {
  const [started, setStarted] = useState<SystemId | null>(null);
  const state = { system: useSystem(), started, onDownload: setStarted };
  return <><Hero {...state} /><Features /><ForCoders /><Download {...state} /><Questions /></>;
}

function Footer() {
  return <footer className="site-footer container">
    <p>Made by <a href={site.author.href}>{site.author.name}</a></p>
    <nav aria-label="Footer"><a href="/blog">Blog</a><a href={site.repository}>GitHub</a><a href={`${site.repository}/blob/main/CONTRIBUTING.md`}>Contribute</a><a href={site.issues}>Report a problem</a><a href="/download/checksums">Checksums</a></nav>
  </footer>;
}

export function App({ page }: { page: Page }) {
  return <><a href="#main-content" className="skip-link">Skip to content</a><Header page={page} /><main id="main-content" tabIndex={-1}>
    {page.kind === "home" ? <Home /> : page.kind === "blog" ? <Blog /> : page.kind === "post" ? <BlogArticle post={page.post} /> : <NotFound />}
  </main><Footer /></>;
}
