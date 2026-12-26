import { useMemo, useState, type JSX, type ReactNode } from "react";
import { CommandPalette, type PaletteItem } from "@takenotes/ui/dom";
import type { PaletteGroup } from "@takenotes/ui";
import {
  COMMAND_GROUPS,
  commandDisabledReason,
  commandGroup,
  fuzzyPositions,
  fuzzyScore,
  parseQuickTask,
  searchCommands,
  searchQuickOpen,
  searchTagList,
  type CommandSearchItem,
  type PaletteKind,
  type QuickOpenItem,
  paletteKindOf,
} from "@takenotes/core/commands/palette";
import { displayPath, noteName } from "./types";

export { fuzzyScore };
export type CommandItem = CommandSearchItem & { run: () => void };

type Row = {
  id: string;
  label: ReactNode;
  sub?: string;
  kbd?: string;
  tag?: string;
  disabled?: string;
  group?: string;
  run: (o: { ctrl: boolean; shift: boolean }) => boolean | void;
};

const PILLS: Array<{ kind: PaletteKind; label: string; key: string }> = [
  { kind: "commands", label: "Commands", key: ">" },
  { kind: "tags", label: "Tags", key: "#" },
  { kind: "schedule", label: "New task", key: "@" },
  { kind: "search", label: "In the text", key: "?" },
];

/** Letters the person typed, emphasised inside the name. */
function Emph({ text, needle }: { text: string; needle: string }): JSX.Element {
  const pos = new Set(fuzzyPositions(text, needle) ?? []);
  if (pos.size === 0) return <>{text}</>;
  return <>{[...text].map((ch, i) => (pos.has(i) ? <b key={i} className="em">{ch}</b> : ch))}</>;
}

/** These can't work on this computer, or in this place, whatever the person does next. */
const NEVER_HERE = /^(workspace\.(switch|openWsl)|app\.checkForUpdates)$/;
/** Doing nothing here (this is the list), or the same as "Find a note". */
const NOT_LISTED = /^(palette\.open|note\.open)$/;

/** Find a note (Ctrl+P) and the command list (Ctrl+Shift+P): one overlay, five modes picked by the first character. */
export function CommandMenu({
  initialQuery = "",
  files,
  recents,
  commands,
  recentCommands,
  tags,
  onOpenFile,
  onCreateFile,
  onAddTask,
  onSearch,
  onOpenTag,
  onClose,
}: {
  initialQuery?: string;
  files: QuickOpenItem[];
  recents: string[];
  commands: CommandItem[];
  recentCommands: string[];
  tags: Array<{ tag: string; count: number }>;
  /** `newTab` opens the note in a new tab (Ctrl+Enter). */
  onOpenFile: (rel: string, opts?: { newTab?: boolean }) => void;
  onCreateFile: (name: string) => void;
  /** Adds a task to the Inbox (the "@" mode). */
  onAddTask: (text: string, scheduled: string) => Promise<boolean>;
  onSearch: (query: string) => void;
  onOpenTag: (tag: string) => void;
  onClose: () => void;
}): JSX.Element {
  // Ctrl+Shift+P opens the palette (commands by default); Ctrl+P opens Quick Open.
  const palette = initialQuery.startsWith(">");
  const [query, setQuery] = useState(initialQuery.replace(/^>\s*/, ""));
  const parsed = paletteKindOf(query);
  // In the palette plain text means a command; a first symbol (# @ ?) switches mode.
  const kind: PaletteKind = palette && parsed.kind === "files" ? "commands" : parsed.kind;
  const text = palette && parsed.kind === "files" ? query.trim() : parsed.text;
  const isPalette = palette || kind !== "files";

  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    if (kind === "files") {
      for (const it of searchQuickOpen(files, text, recents)) {
        const name = noteName(it.relativePath);
        const folder = displayPath(it.relativePath).split("/").slice(0, -1).join("/");
        out.push({
          id: it.relativePath, label: <Emph text={name} needle={text} />, sub: text && it.title && it.title !== name && fuzzyScore(name, text) < 0 ? it.title : folder || undefined,
          run: (o) => { onOpenFile(it.relativePath, { newTab: o.ctrl }); },
        });
      }
      if (text) {
        const none = out.length === 0;
        // Looking comes first, so Enter after a slip of the finger never makes a file.
        out.push({ id: "__inside", label: <>Look for “{text}” inside the notes</>, ...(none ? { group: "No note by that name" } : {}), run: () => { onSearch(text); } });
        out.push({ id: "__create", label: <>Create a note named “{text}”</>, run: () => { onCreateFile(text); } });
      }
    } else if (kind === "commands") {
      // Only what can run now. A typed name also finds the ones that can't, last, and says why.
      const usable = commands.filter((c) => !NOT_LISTED.test(c.id) && (c.enabled !== false || (text !== "" && !NEVER_HERE.test(c.id))) && (text !== "" || !/^view\.tab\d$/.test(c.id)));
      const found = searchCommands(usable, text, recentCommands, text ? 50 : 200);
      const ranked = [...found.filter((c) => c.enabled !== false), ...found.filter((c) => c.enabled === false)];
      const byGroup = text ? null : COMMAND_GROUPS.map((g) => ({ g, items: ranked.filter((c) => commandGroup(c) === g) })).filter((x) => x.items.length > 0);
      const push = (c: CommandItem, group?: string): void => {
        out.push({
          id: c.id, label: <Emph text={c.title} needle={text} />, kbd: c.shortcut || undefined, group,
          sub: c.enabled === false ? undefined : (text ? commandGroup(c) : undefined),
          disabled: c.enabled === false ? commandDisabledReason(c.id) : undefined,
          run: () => { c.run(); },
        });
      };
      if (byGroup) for (const { g, items } of byGroup) items.forEach((c, i) => push(c, i === 0 ? g : undefined));
      else ranked.forEach((c) => push(c));
    } else if (kind === "tags") {
      for (const t of searchTagList(tags, text)) {
        out.push({ id: t.tag, label: <>#<Emph text={t.tag} needle={text} /></>, sub: `${t.count} ${t.count === 1 ? "note" : "notes"}`, run: () => { onOpenTag(t.tag); } });
      }
    } else if (kind === "search") {
      if (text) out.push({ id: "__search", label: <>Look for “{text}” inside the notes</>, run: () => { onSearch(text); } });
    } else if (kind === "schedule") {
      const t = parseQuickTask(text, new Date());
      if (t) {
        out.push({
          id: "__task", label: <>Add “{t.text}”, {t.label === "No date" ? "no date" : t.label}</>, sub: "goes in your Inbox",
          run: () => { void onAddTask(t.text, t.date ? `${t.date}${t.time ? ` ${t.time}` : ""}` : ""); },
        });
      }
    }
    return out;
  }, [kind, text, files, recents, commands, recentCommands, tags, onOpenFile, onCreateFile, onAddTask, onSearch, onOpenTag]);

  const close = onClose;
  const label = isPalette ? "Commands" : "Find a note";
  const placeholder = kind === "commands" ? "Type a command…" : kind === "tags" ? "Find a tag…" : kind === "schedule" ? "Call Ron tomorrow 3pm" : kind === "search" ? "Look inside the notes…" : isPalette ? "Type a command…" : "Find a note…";

  const emptyText = kind === "files" ? "No recent notes yet. Type to find a note." : kind === "commands" ? "No command by that name." : kind === "tags" ? (text ? "No tag by that name." : "No tags yet. Type # and a word in a note to make one.") : kind === "search" ? "Type what to look for." : "Type a task, and a day if it has one.";
  const groups: PaletteGroup<PaletteItem>[] = [];
  for (const r of rows) {
    const item: PaletteItem = {
      id: r.id, label: r.label,
      ...(r.sub ? { description: r.sub } : {}), ...(r.tag ? { tag: r.tag } : {}), ...(r.kbd ? { hint: r.kbd } : {}),
      ...(r.disabled ? { disabledReason: r.disabled } : {}),
    };
    if (r.group || groups.length === 0) groups.push({ ...(r.group ? { heading: r.group } : kind === "files" && text === "" ? { heading: "Recent" } : {}), items: [item] });
    else groups[groups.length - 1]!.items.push(item);
  }

  return (
    <CommandPalette
      label={label}
      placeholder={placeholder}
      query={query}
      onQueryChange={setQuery}
      groups={groups}
      emptyText={emptyText}
      onClose={close}
      onSelect={(item, how) => {
        if (kind === "files" && how.shift) { if (text) { onCreateFile(text); close(); } return; }
        const r = rows.find((x) => x.id === item.id);
        if (!r || r.disabled) return;
        r.run(how);
        close();
      }}
      {...(isPalette ? {
        modes: PILLS.map((p) => ({ id: p.kind, label: p.label, key: p.key, active: kind === p.kind })),
        onModeSelect: (id: string) => {
          const p = PILLS.find((x) => x.kind === id)!;
          setQuery(kind === p.kind && !(palette && p.kind === "commands") ? "" : p.kind === "commands" ? (palette ? "" : ">") : p.key);
        },
      } : {})}
      hints={[
        { keys: ["Enter"], text: kind === "commands" ? "run" : kind === "schedule" ? "add" : "open" },
        ...(kind === "files" ? [{ keys: ["Ctrl", "Enter"], text: "new tab" }, { keys: ["Shift", "Enter"], text: "create" }] : []),
        { keys: ["Esc"], text: "close" },
      ]}
    />
  );
}
