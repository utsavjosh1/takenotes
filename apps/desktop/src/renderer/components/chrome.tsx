import type { JSX, ReactNode } from "react";
import { Button, Icon as SharedIcon, IconButton, Pill, Rail, StatusBar as SharedStatusBar, TitleBar as SharedTitleBar, type RailItem } from "@takenotes/ui/dom";
import appMarkUrl from "../assets/brand/takenotes-symbol-violet.svg";
import type { CommandId } from "@takenotes/core/commands/registry";
import type { WorkspaceInfo } from "@takenotes/contracts/ipc";
import { connectionProblem, saveLabel, type ConnectionView, type DocSaveView } from "../status";
import { SAVE_STATES } from "@takenotes/core/save/decisions";
import type { PageView } from "./pages";

/* ---------- title bar ---------- */
export function TitleBar({ workspace, caption, shortcut, onQuickOpen, onNewNote, panelOpen, onTogglePanel, switcher }: {
  workspace: WorkspaceInfo | null;
  /** The side the system draws its window buttons on. */
  caption: "start" | "end" | "none";
  shortcut: (id: CommandId) => string;
  onQuickOpen?: () => void;
  onNewNote?: () => void;
  panelOpen?: boolean;
  /** Left out while no note is showing: the side panel belongs to a note. */
  onTogglePanel?: () => void;
  switcher?: ReactNode;
}): JSX.Element {
  const start = (
    <>
      <img src={appMarkUrl} className="app-mark" alt="" aria-hidden="true" draggable={false} />
      {workspace ? switcher : <span className="ws-name">takenotes</span>}
    </>
  );
  const center = workspace && onQuickOpen && (
    <button type="button" className="quickopen-launcher" onClick={onQuickOpen} aria-label="Find a note" title={`Find a note (${shortcut("quickOpen.open")})`}>
      <SharedIcon name="search" size="sm" />
      <span>Find a note…</span>
      <kbd className="ui-kbd" aria-hidden="true">{shortcut("quickOpen.open")}</kbd>
    </button>
  );
  const end = workspace && (
    <>
      {onTogglePanel && (
        <IconButton label="Side panel" title={`Side panel (${shortcut("view.toggleRightPanel")})`} aria-pressed={panelOpen} className={panelOpen ? "on" : undefined} onClick={onTogglePanel}>
          <SharedIcon name="split" size="sm" />
        </IconButton>
      )}
      {onNewNote && (
        <Button size="sm" variant="primary" onClick={onNewNote} title={`New note (${shortcut("note.new")})`} aria-label="New note">
          <SharedIcon name="plus" size="xs" />New
        </Button>
      )}
    </>
  );
  return <SharedTitleBar start={start} center={center} end={end} caption={caption} />;
}

/* ---------- activity rail ---------- */
/** What the sidebar can show, in rail order. Everything else is a page. */
export const SIDEBAR_VIEWS = ["files", "search", "favorites"] as const;
export type SidebarView = (typeof SIDEBAR_VIEWS)[number];
export const VIEW_TITLES: Record<SidebarView, string> = { files: "Files", search: "Search", favorites: "Favourites" };

/** One place looks active: the page, Settings, or else the sidebar view. */
export function ActivityRail({ active, shortcut, onView, onPage, onSettings }: {
  active: SidebarView | PageView | "settings";
  shortcut: (id: CommandId) => string;
  onView: (v: SidebarView) => void;
  onPage: (v: PageView) => void;
  onSettings: () => void;
}): JSX.Element {
  const item = (id: SidebarView | PageView | "settings", label: string, icon: RailItem["icon"], onSelect: () => void, command?: CommandId): RailItem => {
    const hint = command ? shortcut(command) : "";
    return { id, label, icon, active: active === id, onSelect, ...(hint ? { hint } : {}) };
  };
  const groups: RailItem[][] = [
    [
      item("files", "Files", "file", () => onView("files")),
      item("search", "Search", "search", () => onView("search"), "search.open"),
      item("favorites", "Favourites", "star", () => onView("favorites")),
    ],
    [
      item("today", "Today", "sun", () => onPage("today"), "today.open"),
      item("tasks", "Tasks", "tasks", () => onPage("tasks"), "tasks.open"),
      item("calendar", "Calendar", "calendar", () => onPage("calendar"), "calendar.open"),
    ],
    [
      item("tags", "Tags", "tag", () => onPage("tags"), "tags.open"),
      item("collections", "Collections", "table", () => onPage("collections"), "collections.open"),
      item("graph", "Graph", "graph", () => onPage("graph"), "graph.open"),
    ],
  ];
  return <Rail groups={groups} footer={[item("settings", "Settings", "gear", onSettings, "settings.open")]} />;
}

/* ---------- status bar ---------- */
const BAD_SAVE: readonly DocSaveView[] = ["conflict", "failed", "error", "deleted", "disconnected"];

/** Left: is my writing safe, then anything that needs attention. Right: the
 * open note's history and length. Nothing that is fine or said elsewhere. */
export function StatusBar({ doc, savedAt, connection, indexWarning, updateVersion, onReviewUpdate, note }: {
  doc: DocSaveView;
  savedAt: string;
  connection: ConnectionView;
  /** Set when some notes were left out of search and links. */
  indexWarning: string | null;
  /** Newer version found by the update check; outlives its dialog. */
  updateVersion?: string | null;
  onReviewUpdate?: () => void;
  /** The note being shown. Null on a page, in Settings, or with nothing open. */
  note: { words: number | null; onHistory: () => void } | null;
}): JSX.Element {
  const save = saveLabel(doc, savedAt);
  const tip = doc === "clean" || doc === "error" ? undefined : SAVE_STATES[doc].tip;
  const problem = connectionProblem(connection, doc);
  return (
    <SharedStatusBar
      start={<>
        {/* The only live region here: words change with every key and must not be announced. */}
        <span role="status">
          {save && (BAD_SAVE.includes(doc) || doc === "readonly"
            ? <Pill tone={doc === "readonly" ? "warn" : "bad"} dot title={tip}>{save}</Pill>
            : <span className={`save-state${doc === "saved" ? " is-saved" : ""}`} title={tip}>{doc === "saved" && <SharedIcon name="check" size="xs" />}{save}</span>)}
          {problem && <Pill tone={connection === "reconnecting" ? "warn" : "bad"} dot>{problem}</Pill>}
        </span>
        {indexWarning && <Pill tone="warn" title={indexWarning} role="note">Search may miss some notes</Pill>}
        {updateVersion && onReviewUpdate && (
          <Button size="sm" variant="ghost" onClick={onReviewUpdate}>Update to {updateVersion}</Button>
        )}
      </>}
      end={note && <>
        <Button size="sm" variant="ghost" onClick={note.onHistory} title="Earlier versions of this note">History</Button>
        {note.words !== null && <span>{note.words.toLocaleString()} {note.words === 1 ? "word" : "words"}</span>}
      </>}
    />
  );
}
