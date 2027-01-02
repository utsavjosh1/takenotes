import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from "react";
import type { EditorView } from "@codemirror/view";
import { openSearchPanel } from "@codemirror/search";
import { createEditor } from "../editor/create-editor";
import { flashLine } from "../editor/flash";
import type { LinkCompleteDeps } from "../editor/complete";
import { workspaceIndex } from "../index/workspace-index";
import { aliasCandidates, blockCandidates, fileCandidates, type LinkFormat } from "@takenotes/core/links/completion";
import {
  applyLinkAddress,
  cmdHeading,
  cmdTask,
  LINK_ADDRESS_ERROR,
  linkAt,
  validWebAddress,
  wikilinkAt,
} from "../editor/format";
import { cmdBold, cmdItalic, cmdStrike } from "../editor/typing-marks";
import { picturesChanged, titleChanged } from "../editor/wysiwyg";
import { loadPicture } from "../editor/pictures";
import type { DirectoryEntry } from "@takenotes/contracts/ipc";
import { pictureFinder } from "@takenotes/core/attachments/pictures";
import { Button, Dialog, Icon, TextField } from "@takenotes/ui/dom";
import { resolveLinkTarget } from "@takenotes/core/index/edges";
import { appZoom, displayPath, fileName } from "./types";

type FormatCommand = (view: EditorView) => boolean;

type BubbleState = {
  top: number;
  left: number;
  below: boolean;
};

const isMac = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
const mod = isMac ? "\u2318" : "Ctrl";

const FORMAT_BUTTONS: { label: ReactNode; title: string; run: FormatCommand | "link" }[] = [
  { label: <b>B</b>, title: `Bold (${mod}+B)`, run: cmdBold },
  { label: <i>I</i>, title: `Italic (${mod}+I)`, run: cmdItalic },
  { label: <s>S</s>, title: `Strikethrough (${mod}+Shift+X)`, run: cmdStrike },
  { label: <Icon name="heading" size="xs" />, title: `Heading (${mod}+Shift+H)`, run: cmdHeading },
  { label: <Icon name="tasks" size="xs" />, title: `To-do (${mod}+Shift+9)`, run: cmdTask },
  { label: <Icon name="link" size="xs" />, title: `Link (${mod}+K)`, run: "link" },
];

function noteTitle(relativePath: string): string {
  return fileName(relativePath).replace(/\.(md|markdown|txt)$/i, "");
}

/** Single-surface WYSIWYG pane (ADR-0015). One CodeMirror instance per open
 * document for the lifetime of the tab (a new title does not replace it): it
 * is mounted on document/settings change and never destroyed for visual mode switching (there is no second
 * mode). CodeMirror owns document/undo/selection; the shared doc registry
 * owns content truth.
 *
 * Cross-pane sync: when the doc content changes WITHOUT this pane (other
 * pane edited, reload-from-disk, draft restore) and this editor is
 * unfocused, the change is dispatched into the view so both panes agree.
 * A focused editor owns its text — the revision guard (P1-05) protects
 * its saves, so we never rewrite under an active cursor. All user
 * mutations (typing, formatting, checkbox widgets, link edits) flow as
 * CodeMirror transactions → onChange → document state → autosave. */
export function PaneView({
  sessionId,
  replaced,
  content,
  relativePath,
  workspaceId,
  pictureFiles,
  lineNumbers,
  wordWrap,
  livePreview,
  linkFormat,
  useWikilinks,
  fullWidth,
  /** Step 9: inline note-title row. False hides it (tab still names the file). */
  inlineTitle = true,
  reportCursor,
  onEdit,
  onCursor,
  onTitleCommit,
  onOpenWikilink,
  onHoverLink,
  titleTools,
  meta,
  plainText,
  validateTitle,
}: {
  /** `sessionOf(doc)`: stays the same when the note is renamed. */
  sessionId: string;
  /** Goes up when the text was replaced from outside this editor. */
  replaced: number;
  content: string;
  relativePath: string;
  lineNumbers: boolean;
  wordWrap: boolean;
  livePreview: boolean;
  /** `[[` insertion style (shortest/relative/absolute). */
  linkFormat: LinkFormat;
  /** Off writes `[label](path.md)` file links instead of `[[…]]`. */
  useWikilinks: boolean;
  workspaceId: string;
  /** Every picture in the workspace, where the ones a note links to are looked up. Null while it is being read. */
  pictureFiles: DirectoryEntry[] | null;
  fullWidth: boolean;
  inlineTitle?: boolean;
  /** Only the active pane reports cursor position to the status strip. */
  reportCursor: boolean;
  onEdit: (sessionId: string, content: string) => void;
  onCursor: (line: number, col: number) => void;
  /** False when the note kept its old name. */
  onTitleCommit: (title: string) => Promise<boolean>;
  onOpenWikilink: (target: string) => void;
  /** Step 2 hover preview: pane-view reports the hovered [[target]] + coords
   * (400ms debounce); App resolves + renders the card at its root so this
   * file never renders a second reading surface (single-surface invariant). */
  onHoverLink?: (target: string | null, x: number, y: number) => void;
  /** Star / more buttons beside the title (shell-owned). */
  titleTools?: ReactNode;
  /** One quiet line under the title: folder · last edit · tags. */
  meta?: ReactNode;
  /** Says that the note is shown as plain text, with the way back. Takes the place of `meta`. */
  plainText?: ReactNode;
  /** Live title check (plain-words problem or null); shown under the title. */
  validateTitle?: (title: string) => string | null;
}): JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const findRef = useRef<HTMLDivElement>(null);
  const renderedRef = useRef<string>("");
  const syncing = useRef(false);
  const reportPlace = useRef<() => void>(() => undefined);
  const replacedRef = useRef(replaced);
  const cbRef = useRef({ onEdit, onCursor, reportCursor, onOpenWikilink, onHoverLink, onSelectionActivity: (_v: EditorView) => {} });
  cbRef.current.onEdit = onEdit;
  cbRef.current.onCursor = onCursor;
  cbRef.current.reportCursor = reportCursor;
  cbRef.current.onOpenWikilink = onOpenWikilink;
  cbRef.current.onHoverLink = onHoverLink;
  const [titleDraft, setTitleDraft] = useState(() => noteTitle(relativePath));
  const [bubble, setBubble] = useState<BubbleState | null>(null);
  const [linkDialog, setLinkDialog] = useState<{ initial: string } | null>(null);
  const [linkDraft, setLinkDraft] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const linkFieldRef = useRef<HTMLInputElement>(null);
  const titleError = validateTitle ? validateTitle(titleDraft.trim()) : null;

  useEffect(() => {
    setTitleDraft(noteTitle(relativePath));
    viewRef.current?.dispatch({ effects: titleChanged.of(null) });
  }, [relativePath]);

  // A brand-new empty note opens with its title selected, so typing names it.
  useEffect(() => {
    if (content === "" && /^Untitled( \d+)?$/.test(noteTitle(relativePath))) {
      const t = window.setTimeout(() => {
        const input = ref.current?.closest(".editor-col")?.querySelector<HTMLTextAreaElement>(".note-title-input");
        input?.focus();
        input?.select();
      }, 50);
      return () => window.clearTimeout(t);
    }
    return undefined;
    // Only on open: later edits must not steal focus back to the title.
  }, [sessionId]);

  const committing = useRef<string | null>(null);
  const commitTitle = (): void => {
    const next = titleDraft.trim();
    if (titleError) return;
    if (!next || next === noteTitle(relativePath)) {
      setTitleDraft(noteTitle(relativePath));
      return;
    }
    // Enter commits and then moves the caret, which commits again on blur.
    if (committing.current === next) return;
    committing.current = next;
    void onTitleCommit(next).then((renamed) => {
      if (!renamed) setTitleDraft((draft) => (draft.trim() === next ? noteTitle(linkCtx.current.relativePath) : draft));
    }).finally(() => { committing.current = null; });
  };

  const plain = plainText !== undefined;
  const sessionKey = `${sessionId}|ln${lineNumbers ? 1 : 0}|ww${wordWrap ? 1 : 0}|lp${livePreview ? 1 : 0}|pt${plain ? 1 : 0}`;

  // `[[` completion feeds index-backed candidates through editor-owned
  // callbacks: files (folder-path disambiguation) + aliases, headings and
  // `^block` ids of the resolved file (`[[#` addresses the active note).
  // Context flows through a mutable ref so settings or
  // title renames never remount the editor mid-typing.
  const linkCtx = useRef({ workspaceId, relativePath, linkFormat, useWikilinks });
  linkCtx.current = { workspaceId, relativePath, linkFormat, useWikilinks };

  // Pictures: looked up in the workspace's own list of files, so a note can
  // only ever show what is in the workspace.
  const pictureList = useMemo(
    () => pictureFiles?.map((f) => `${f.relativePath}|${f.size}|${f.mtimeMs}`).join("\n") ?? null,
    [pictureFiles],
  );
  // Remade only when a picture came, went or changed, not on every save.
  const findPicture = useMemo(() => (pictureFiles ? pictureFinder(pictureFiles) : null), [pictureList]);
  const findPictureRef = useRef(findPicture);
  findPictureRef.current = findPicture;

  const completerRef = useRef<LinkCompleteDeps | null>(null);
  if (!completerRef.current) {
    completerRef.current = {
      listFiles: () => fileCandidates(workspaceIndex.list(linkCtx.current.workspaceId)),
      listHeadings: (path) =>
        (workspaceIndex.get(linkCtx.current.workspaceId, path)?.headings ?? []).map((h) => ({
          text: h.text,
          level: h.level,
        })),
      listBlocks: (path) => {
        const entry = workspaceIndex.get(linkCtx.current.workspaceId, path);
        return entry ? blockCandidates(entry) : [];
      },
      listAliases: () => aliasCandidates(workspaceIndex.list(linkCtx.current.workspaceId)),
      activePath: () => linkCtx.current.relativePath,
      linkFormat: () => linkCtx.current.linkFormat,
      useWikilinks: () => linkCtx.current.useWikilinks,
    };
  }

  // Mount / remount when the pane switches documents or toggles settings.
  // `content` here is the prop value at mount time — the base this editor
  // instance renders; later changes arrive via the sync effect below.
  // There is intentionally no mode dimension: the editor stays mounted.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.replaceChildren();
    renderedRef.current = content;
    const linkCompleter = completerRef.current;
    const session = createEditor(el, content, {
      lineNumbers,
      wordWrap,
      livePreview,
      plain,
      ...(findRef.current ? { findHost: findRef.current } : {}),
      onLink: (v) => {
        const sel = v.state.selection.main;
        const link = sel.empty ? linkAt(v.state, sel.head) : null;
        setLinkDraft(link?.url ?? "");
        setLinkError(null);
        setLinkDialog({ initial: link?.url ?? "" });
      },
      title: () => noteTitle(linkCtx.current.relativePath),
      linkExists: (target) => {
        const files = workspaceIndex.list(linkCtx.current.workspaceId).map((e) => e.relativePath);
        return resolveLinkTarget(target, files) !== null || files.some((f) => noteTitle(f).toLowerCase() === target.trim().toLowerCase());
      },
      ...(linkCompleter ? { linkCompleter } : {}),
      pictures: {
        find: (ref) => findPictureRef.current?.(ref, linkCtx.current.relativePath) ?? null,
        load: (file) => loadPicture(linkCtx.current.workspaceId, file),
      },
      onChange: (c) => {
        renderedRef.current = c;
        // Text that arrived from outside is already the note's text. Sending
        // it back could undo a newer edit, and the two would chase each other.
        if (!syncing.current) cbRef.current.onEdit(sessionId, c);
      },
      onCursor: (l, c) => {
        if (cbRef.current.reportCursor) cbRef.current.onCursor(l, c);
        reportPlace.current();
      },
      onSelectionActivity: (v) => cbRef.current.onSelectionActivity(v),
    });
    viewRef.current = session.view;
    // Ctrl/Cmd+click on a wikilink label opens the target note. Plain
    // clicks only move the cursor — the editor never navigates away, and
    // external URLs never open from here.
    const onEditorClick = (e: MouseEvent): void => {
      if (!e.metaKey && !e.ctrlKey) return;
      const view = viewRef.current;
      if (!view) return;
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (pos === null) return;
      const target = wikilinkAt(view.state, pos);
      if (!target) return;
      e.preventDefault();
      cbRef.current.onOpenWikilink(target);
    };
    session.view.dom.addEventListener("click", onEditorClick);
    return () => {
      session.view.dom.removeEventListener("click", onEditorClick);
      session.destroy();
      viewRef.current = null;
    };
    // Deps are intentionally just the session key: remount only on
    // document or settings switch; content/callbacks flow through refs
    // and effects so typing never recreates the editor.
  }, [sessionKey]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: picturesChanged.of(null) });
  }, [pictureList, relativePath]);

  // Find and replace share one CodeMirror search panel: it ships with
  // replace / replace-all controls, so both events open the same panel.
  useEffect(() => {
    const onFind = (): void => {
      if (!cbRef.current.reportCursor) return;
      const view = viewRef.current;
      if (!view) return;
      openSearchPanel(view);
    };
    window.addEventListener("takenotes:editor-find", onFind);
    window.addEventListener("takenotes:editor-replace", onFind);
    return () => {
      window.removeEventListener("takenotes:editor-find", onFind);
      window.removeEventListener("takenotes:editor-replace", onFind);
    };
  }, []);

  // Step 2: internal drag-into-note inserts [[relative/path]] at the cursor.
  // Tree rows set `takenotes/rel-path`; the editor section drop handler
  // forwards it here so CodeMirror owns the transaction.
  useEffect(() => {
    const onInsertLink = (e: Event): void => {
      const view = viewRef.current;
      // The focus may be anywhere by now: a dialog gave it back to what opened it.
      if (!view || !view.dom.closest(".pane.active")) return;
      const rel = (e as CustomEvent<string>).detail;
      if (!rel || typeof rel !== "string") return;
      const head = view.state.selection.main.head;
      view.dispatch({ changes: { from: head, to: head, insert: `[[${rel}]]` }, scrollIntoView: true });
      view.focus();
    };
    window.addEventListener("takenotes:insert-link", onInsertLink);
    return () => window.removeEventListener("takenotes:insert-link", onInsertLink);
  }, []);

  // Template insert (productivity step 1): rendered text lands at the
  // cursor via a CodeMirror transaction, so undo stays a single step.
  useEffect(() => {
    const onInsertText = (e: Event): void => {
      const view = viewRef.current;
      // The focus may be anywhere by now: a dialog gave it back to what opened it.
      if (!view || !view.dom.closest(".pane.active")) return;
      const text = (e as CustomEvent<string>).detail;
      if (!text || typeof text !== "string") return;
      const head = view.state.selection.main.head;
      // After a picture the writing goes on below it, not in front of it.
      const after = e.type === "takenotes:insert-attachment-text" ? { selection: { anchor: head + text.length } } : {};
      view.dispatch({ changes: { from: head, to: head, insert: text }, ...after, scrollIntoView: true });
      view.focus();
    };
    // Attachment inserts (Step 4) land exactly like template text: at
    // the cursor, one undo step, active pane only.
    window.addEventListener("takenotes:insert-template-text", onInsertText);
    window.addEventListener("takenotes:insert-attachment-text", onInsertText);
    return () => {
      window.removeEventListener("takenotes:insert-template-text", onInsertText);
      window.removeEventListener("takenotes:insert-attachment-text", onInsertText);
    };
  }, []);

  // Floating format bubble (Notion-style): select text → bold/italic/list
  // buttons; cursor inside a link → URL field. mousedown is prevented so
  // focus and selection never leave the editor.
  const runCmd = useCallback((cmd: FormatCommand) => {
    const view = viewRef.current;
    if (!view) return;
    cmd(view);
    view.focus();
  }, []);

  const hideBubble = useCallback(() => setBubble(null), []);

  useEffect(() => {
    cbRef.current.onSelectionActivity = (view: EditorView) => {
      if (!cbRef.current.reportCursor || !view.hasFocus) {
        setBubble(null);
        return;
      }
      const sel = view.state.selection.main;
      const coords = view.coordsAtPos(sel.head);
      if (!coords) {
        setBubble(null);
        return;
      }
      if (!sel.empty) {
        const zoom = appZoom();
        const left = Math.max(110, Math.min(coords.left / zoom, window.innerWidth / zoom - 110));
        const below = coords.top / zoom < 124;
        setBubble({ top: below ? coords.bottom / zoom + 8 : coords.top / zoom - 8, left, below });
        return;
      }
      setBubble(null);
    };
  }, []);

  // Scrolling and resizing (a panel, focus mode, the window) reposition text
  // without editor updates — hide the bubble until the next selection change
  // re-anchors it.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.addEventListener("scroll", hideBubble, true);
    const resized = new ResizeObserver(hideBubble);
    if (scrollRef.current) resized.observe(scrollRef.current);
    return () => { window.removeEventListener("scroll", hideBubble, true); resized.disconnect(); };
  }, [hideBubble]);

  // "On this page" marks the part being read: where the caret is while it is
  // on screen, otherwise the top of what is showing.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let frame = 0;
    const report = (): void => {
      frame = 0;
      const view = viewRef.current;
      if (!view) return;
      const box = scroller.getBoundingClientRect();
      const top = (pos: number): number => view.documentTop + view.lineBlockAt(pos).top * view.scaleY;
      const caret = view.state.selection.main.head;
      const caretTop = top(caret);
      const pos = caretTop >= box.top && caretTop <= box.bottom
        ? caret : view.lineBlockAtHeight((box.top + box.height / 5 - view.documentTop) / view.scaleY).from;
      window.dispatchEvent(new CustomEvent("takenotes:reading-line", { detail: view.state.doc.lineAt(pos).number }));
    };
    const soon = (): void => { frame ||= requestAnimationFrame(report); };
    reportPlace.current = soon;
    scroller.addEventListener("scroll", soon, { passive: true });
    soon();
    return () => { scroller.removeEventListener("scroll", soon); cancelAnimationFrame(frame); };
  }, [sessionKey]);

  const submitLink = (): void => {
    if (!validWebAddress(linkDraft)) { setLinkError(LINK_ADDRESS_ERROR); return; }
    const view = viewRef.current;
    setLinkDialog(null);
    if (view) { applyLinkAddress(view, linkDraft); view.focus(); }
  };

  // Step 2 Outline click-navigate + Favorites anchor jumps: scroll to a
  // 1-based line without disturbing selection more than necessary.
  useEffect(() => {
    const onGotoLine = (e: Event): void => {
      const view = viewRef.current;
      if (!view) return;
      const line = (e as CustomEvent<number>).detail;
      if (typeof line !== "number" || line < 1) return;
      const clamped = Math.min(line, view.state.doc.lines);
      const pos = view.state.doc.line(clamped).from;
      view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
      view.focus();
      flashLine(view, pos);
    };
    window.addEventListener("takenotes:goto-line", onGotoLine);
    return () => window.removeEventListener("takenotes:goto-line", onGotoLine);
  }, []);

  // Step 2 Page Preview: hover 400ms over a [[link]] reports target + coords;
  // App resolves (index-backed, resolved targets only) and renders the card
  // at its root. Unresolved targets report nothing.
  const hoverTimer = useRef<number | null>(null);
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const clear = (): void => {
      if (hoverTimer.current !== null) { window.clearTimeout(hoverTimer.current); hoverTimer.current = null; }
      cbRef.current.onHoverLink?.(null, 0, 0);
    };
    const onMove = (e: MouseEvent): void => {
      const v = viewRef.current;
      const report = cbRef.current.onHoverLink;
      if (!v || !report) return;
      const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
      const target = pos === null ? null : wikilinkAt(v.state, pos);
      if (!target) { clear(); return; }
      if (hoverTimer.current !== null) return;
      const { clientX: x, clientY: y } = e;
      hoverTimer.current = window.setTimeout(() => {
        hoverTimer.current = null;
        // Re-verify the cursor still sits on the same link before reporting.
        const vv = viewRef.current;
        if (!vv) return;
        const p = vv.posAtCoords({ x, y });
        const t = p === null ? null : wikilinkAt(vv.state, p);
        if (t) report(t, x, y);
      }, 400);
    };
    const dom = view.dom;
    dom.addEventListener("mousemove", onMove);
    dom.addEventListener("mouseleave", clear);
    dom.addEventListener("mousedown", clear);
    return () => {
      dom.removeEventListener("mousemove", onMove);
      dom.removeEventListener("mouseleave", clear);
      dom.removeEventListener("mousedown", clear);
      if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
    };
  }, [sessionKey]);

  // Sync changes that arrived without this pane (sibling edit, reload,
  // restore, remote save). Under an active cursor only when the text was
  // really replaced: leaving the old text there would let the next key write
  // it over the new file. Otherwise `content` is just this editor, one render late.
  useEffect(() => {
    const view = viewRef.current;
    const fromOutside = replacedRef.current !== replaced;
    replacedRef.current = replaced;
    if (!view || content === renderedRef.current) return;
    if (view.hasFocus && !fromOutside) return;
    // Replace only what differs, so the caret, scroll and undo history survive.
    const cur = view.state.doc.toString();
    let start = 0;
    const max = Math.min(cur.length, content.length);
    while (start < max && cur.charCodeAt(start) === content.charCodeAt(start)) start++;
    let endCur = cur.length;
    let endNew = content.length;
    while (endCur > start && endNew > start && cur.charCodeAt(endCur - 1) === content.charCodeAt(endNew - 1)) { endCur--; endNew--; }
    syncing.current = true;
    try {
      view.dispatch({ changes: { from: start, to: endCur, insert: content.slice(start, endNew) } });
    } finally {
      syncing.current = false;
    }
    renderedRef.current = content;
  }, [content, replaced]);

  return (
    <>
    <div className="find-host" ref={findRef} />
    <div className="editor-scroll" ref={scrollRef}>
      <div className={`editor-col${fullWidth ? " full-width" : ""}`}>
        {inlineTitle && <div className="note-title-row">
          {/* Before the title in the code, after it on screen: Tab goes from the title straight to the text. */}
          {titleTools && <div className="title-tools">{titleTools}</div>}
          {/* Grows with the name, so a long title wraps instead of hiding its end. */}
          <textarea
            className="note-title-input"
            aria-label="Note title"
            dir="auto"
            rows={1}
            spellCheck={false}
            value={titleDraft}
            placeholder="Untitled"
            aria-invalid={titleError ? true : undefined}
            aria-describedby={titleError ? "note-title-error" : undefined}
            onChange={(e) => setTitleDraft(e.target.value.replace(/\s*[\r\n]+\s*/g, " "))}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                commitTitle();
                viewRef.current?.focus();
              } else if (e.key === "ArrowDown" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
                const box = e.currentTarget;
                const oneLine = box.clientHeight < 2 * parseFloat(getComputedStyle(box).lineHeight);
                if (!oneLine && box.selectionEnd < box.value.length) return;
                e.preventDefault();
                viewRef.current?.focus();
              }
            }}
          />
        </div>}
        {inlineTitle && titleError && <p id="note-title-error" className="note-title-error" role="alert">{titleError}</p>}
        {plainText ?? (inlineTitle && meta && <div className="note-meta">{meta}</div>)}
        <div ref={ref} className="editor-host" aria-label={`Editing ${displayPath(relativePath)}`} />
      </div>
      {linkDialog && (
        <Dialog title="Add a link" onClose={() => { setLinkDialog(null); viewRef.current?.focus(); }} initialFocus={linkFieldRef}
          footer={<><Button onClick={() => { setLinkDialog(null); viewRef.current?.focus(); }}>Cancel</Button><Button variant="primary" onClick={submitLink}>Add link</Button></>}>
          <form onSubmit={(e) => { e.preventDefault(); submitLink(); }}>
            <TextField label="Web address" ref={linkFieldRef} value={linkDraft} placeholder="https://example.com"
              error={linkError ?? undefined} onChange={(e) => { setLinkDraft(e.target.value); setLinkError(null); }} />
          </form>
        </Dialog>
      )}
      {bubble && (
        <div
          className="fmt-bubble"
          role="toolbar"
          aria-label="Format selection"
          style={{ top: bubble.top, left: bubble.left, transform: bubble.below ? "translate(-50%, 0)" : "translate(-50%, -100%)" }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {FORMAT_BUTTONS.map((b) => (
            <button
              key={b.title}
              className="fmt-btn"
              title={b.title}
              aria-label={b.title.split(" (")[0]}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (b.run === "link") {
                  const v = viewRef.current;
                  if (!v) return;
                  setBubble(null);
                  setLinkDraft(""); setLinkError(null); setLinkDialog({ initial: "" });
                } else runCmd(b.run);
              }}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}
    </div>
    </>
  );
}
