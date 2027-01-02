import { useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from "react";
import { Button, Checkbox, IconButton, Input } from "@takenotes/ui/dom";
import { classifyAttachment } from "@takenotes/core/attachments/import";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import type { Edge } from "@takenotes/core/index/edges";
import type { PropertyRegistry } from "@takenotes/core/index/properties";
import { backlinksFor, mentionContext, outgoingFor } from "@takenotes/core/links/backlinks";
import { editDetail, headingAt, panelHeadings, readDetails, type DetailField } from "@takenotes/core/links/side-panel";
import { Icon } from "./icons";

const stem = (rel: string): string => (rel.replace(/\\/g, "/").split("/").pop() ?? rel).replace(/\.md$/i, "");
const folder = (rel: string): string => {
  const p = rel.replace(/\\/g, "/");
  const i = p.lastIndexOf("/");
  return i < 0 ? "Top folder" : p.slice(0, i);
};

/** The note stays responsive while typing: the panel reads a copy that trails by 200 ms. */
function useTrailing<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export type SidePanelDoc = { key: string; relativePath: string; content: string };

export function SidePanel({
  doc, sliding, entries, edges, registry, onClose, onGotoLine, onOpen, onCreate, onLinkIt, onEditContent, onFixAsText, onPinHeading, onOpenDetails,
}: {
  doc: SidePanelDoc | null;
  /** Slides over the note instead of sitting beside it. */
  sliding: boolean;
  entries: DocumentIndexEntry[];
  edges: Edge[];
  registry: PropertyRegistry;
  onClose: () => void;
  onGotoLine: (line: number) => void;
  onOpen: (rel: string) => void;
  /** Creates the note a link points to. */
  onCreate: (target: string) => void;
  /** Turns plain text in another note into a link to this one. */
  onLinkIt: (from: string, matchedText: string, target: string) => void;
  /** Writes new text for the open note (goes through the editor, so undo and saving work). */
  onEditContent: (key: string, content: string) => void;
  onFixAsText: (key: string) => void;
  /** Adds a heading of the open note to Favourites. */
  onPinHeading: (rel: string, heading: string) => void;
  /** Opens the page that lists details across notes. */
  onOpenDetails: () => void;
}): JSX.Element {
  const shown = useTrailing(doc, 200);
  return (
    <aside className={`sidebar right rightpanel${sliding ? " is-sliding" : ""}`} aria-label="About this note">
      <div className="sidebar-head">
        <h2 className="sidebar-title">About this note</h2>
        <IconButton label="Close side panel" onClick={onClose}><Icon name="x" /></IconButton>
      </div>
      <div className="sidebar-body sp-body">
        {shown ? <PanelSections doc={shown} live={doc} entries={entries} edges={edges} registry={registry}
          onGotoLine={onGotoLine} onOpen={onOpen} onCreate={onCreate} onLinkIt={onLinkIt} onEditContent={onEditContent} onFixAsText={onFixAsText} onPinHeading={onPinHeading} onOpenDetails={onOpenDetails} />
          : <p className="sp-empty">Open a note to see what links to it.</p>}
      </div>
    </aside>
  );
}

/** The line being read in the open note, sent by the editor as it scrolls and as the caret moves. */
function useReadingLine(): number {
  const [line, setLine] = useState(0);
  useEffect(() => {
    const onLine = (e: Event): void => setLine((e as CustomEvent<number>).detail);
    window.addEventListener("takenotes:reading-line", onLine);
    return () => window.removeEventListener("takenotes:reading-line", onLine);
  }, []);
  return line;
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }): JSX.Element {
  return (
    <section aria-label={title}>
      <h3 className="side-section">{title}{count !== undefined && <span className="count"> {count}</span>}</h3>
      {children}
    </section>
  );
}

function NoteRow({ rel, onOpen }: { rel: string; onOpen: (rel: string) => void }): JSX.Element {
  return (
    <div className="side-row">
      <button type="button" className="side-main" title={rel} onClick={() => onOpen(rel)}>
        <span className="side-label" dir="auto">{stem(rel)}</span><span className="side-hint" dir="auto">{folder(rel)}</span>
      </button>
    </div>
  );
}

function isInView(row: HTMLElement): boolean {
  const panel = row.closest<HTMLElement>(".sp-body");
  if (!panel) return true;
  const box = panel.getBoundingClientRect();
  const at = row.getBoundingClientRect();
  return at.bottom > box.top && at.top < box.bottom;
}

function PanelSections({ doc, live, entries, edges, registry, onGotoLine, onOpen, onCreate, onLinkIt, onEditContent, onFixAsText, onPinHeading, onOpenDetails }: {
  doc: SidePanelDoc; live: SidePanelDoc | null; entries: DocumentIndexEntry[]; edges: Edge[]; registry: PropertyRegistry;
  onGotoLine: (n: number) => void; onOpen: (rel: string) => void; onCreate: (t: string) => void;
  onLinkIt: (from: string, matched: string, target: string) => void; onEditContent: (k: string, c: string) => void; onFixAsText: (k: string) => void;
  onPinHeading: (rel: string, heading: string) => void; onOpenDetails: () => void;
}): JSX.Element {
  const title = stem(doc.relativePath);
  const headings = useMemo(() => panelHeadings(doc.content, title), [doc.content, title]);
  const current = headingAt(headings, useReadingLine());
  const currentRow = useRef<HTMLDivElement>(null);
  const lastRow = useRef<HTMLDivElement | null>(null);
  // A long outline follows the text, but only while its marked row is in view:
  // someone who scrolled down to Details stays there.
  useEffect(() => {
    const row = currentRow.current;
    const seen = !lastRow.current?.isConnected || isInView(lastRow.current);
    lastRow.current = row;
    if (row && seen) row.scrollIntoView({ block: "nearest" });
  }, [current]);
  const { linked, unlinked } = useMemo(() => backlinksFor(edges, entries, doc.relativePath), [edges, entries, doc.relativePath]);
  const outgoing = useMemo(() => {
    const seen = new Set<string>();
    return outgoingFor(edges, doc.relativePath).filter((o) => {
      const k = o.to ?? `?${o.target.toLowerCase()}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [edges, doc.relativePath]);
  const linkedNotes = useMemo(() => [...new Set(linked.map((l) => l.from))], [linked]);
  const details = useMemo(() => readDetails(doc.content, registry), [doc.content, registry]);

  return (
    <>
      {linkedNotes.length + unlinked.length + outgoing.length === 0 && (
        <p className="sp-empty">Nothing links here yet. Type [[ while you write to link to another note.</p>
      )}
      {headings.length > 0 && (
        <Section title="On this page">
          {headings.map((h) => (
            <div key={`${h.line}:${h.text}`} ref={h === current ? currentRow : undefined} className={`side-row${h === current ? " is-current" : ""}`}>
              <button type="button" className="side-main" aria-current={h === current ? "location" : undefined} title={h.text}
                style={{ paddingInlineStart: 8 + h.indent * 12 }} onClick={() => onGotoLine(h.line)}>
                <span className="side-label" dir="auto">{h.text}</span>
              </button>
              <IconButton className="side-remove" label={`Add ${h.text} to Favourites`} title="Add to Favourites" onClick={() => onPinHeading(doc.relativePath, h.text)}><Icon name="star" /></IconButton>
            </div>
          ))}
        </Section>
      )}
      {linkedNotes.length > 0 && (
        <Section title="Linked from" count={linkedNotes.length}>
          {linkedNotes.map((from) => <NoteRow key={from} rel={from} onOpen={onOpen} />)}
        </Section>
      )}
      {unlinked.length > 0 && (
        <Section title="Mentioned without a link" count={unlinked.length}>
          {unlinked.map((u) => (
            <div key={u.from} className="side-row sp-mention">
              <button type="button" className="side-main" title={u.from} onClick={() => onOpen(u.from)}>
                <span className="side-label" dir="auto">{stem(u.from)}</span>
                <span className="sp-line" dir="auto">{mentionContext(entries, u) ?? `“${u.matchedText}”`}</span>
              </button>
              <Button size="sm" aria-label={`Link it in ${stem(u.from)}`} onClick={() => onLinkIt(u.from, u.matchedText, doc.relativePath)}>Link it</Button>
            </div>
          ))}
        </Section>
      )}
      {outgoing.length > 0 && (
        <Section title="Links to" count={outgoing.length}>
          {outgoing.map((o) => o.to ? <NoteRow key={o.to} rel={o.to} onOpen={onOpen} /> : (
            <div key={`?${o.target}`} className="sp-missing">
              <span className="side-label" dir="auto" title={classifyAttachment(o.target) === "unsupported" ? "No note with this name yet" : o.target}>{o.target || "Empty link"}</span>
              {/* A picture or a recording is not a note waiting to be written. */}
              {o.target && classifyAttachment(o.target) === "unsupported" && <Button size="sm" aria-label={`Create it: ${o.target}`} onClick={() => onCreate(o.target)}>Create it</Button>}
            </div>
          ))}
        </Section>
      )}
      {details.broken ? (
        <Section title="Details">
          <div className="sp-warn" role="alert">
            <p>The details at the top of this note can’t be read, so they can’t be edited here.</p>
            <Button size="sm" onClick={() => onFixAsText(doc.key)}>Fix as text</Button>
          </div>
        </Section>
      ) : details.fields.length > 0 && (
        <Section title="Details">
          {details.fields.map((f) => (
            <DetailRow key={f.name} field={f} content={doc.content} disabled={!live || live.content !== doc.content}
              onSave={(c) => live && onEditContent(live.key, c)} />
          ))}
          <Button size="sm" variant="ghost" onClick={onOpenDetails}>See details across notes</Button>
        </Section>
      )}
    </>
  );
}

/** A value reads as plain text and turns into a field when it is chosen. */
function DetailRow({ field, content, disabled, onSave }: { field: DetailField; content: string; disabled: boolean; onSave: (content: string) => void }): JSX.Element {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const backToButton = useRef(false);
  useEffect(() => { setDraft(null); setError(null); }, [field.value]);
  useEffect(() => {
    if (draft === null && backToButton.current) { backToButton.current = false; button.current?.focus(); }
  }, [draft]);
  const commit = (raw: string | boolean): void => {
    if (String(raw) === String(field.value)) { setDraft(null); setError(null); return; }
    const res = editDetail(content, field, raw);
    if ("error" in res) { setError(res.error); return; }
    setDraft(null);
    setError(null);
    onSave(res.content);
  };
  const id = `detail-${field.name}`;
  const shown = field.kind === "datetime" ? String(field.value).replace("T", " ") : String(field.value);
  return (
    <div className="sp-prop">
      <label htmlFor={id} className="sp-pk" dir="auto">{field.name}</label>
      {field.kind === "checkbox" ? (
        <Checkbox id={id} checked={field.value === true} disabled={disabled} onChange={(e) => commit(e.target.checked)} />
      ) : draft === null ? (
        <button ref={button} id={id} type="button" className="sp-value" dir="auto" title={`Change ${field.name}`} disabled={disabled}
          aria-label={`${field.name}: ${shown || "empty"}`} onClick={() => setDraft(String(field.value))}>{shown || "Empty"}</button>
      ) : (
        <Input id={id} className="sp-pv" value={draft} autoFocus dir="auto" onFocus={(e) => e.target.select()}
          type={field.kind === "date" ? "date" : field.kind === "datetime" ? "datetime-local" : field.kind === "number" ? "number" : "text"}
          aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); backToButton.current = true; commit(draft); }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); backToButton.current = true; setDraft(null); setError(null); }
          }} />
      )}
      {error && <p id={`${id}-error`} className="sp-err" role="alert">{error}</p>}
    </div>
  );
}
