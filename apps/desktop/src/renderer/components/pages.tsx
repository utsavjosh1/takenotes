/** Full-width pages: Today and Tasks, plus the frame the other pages share.
 * They open in place of the note; every row leads back to its note. */
import { useMemo, useState, type DragEvent, type JSX, type ReactNode } from "react";
import { Button, Checkbox, Chip, EmptyState, Segment, Select } from "@takenotes/ui/dom";
import { collectCalendarRange } from "@takenotes/core/productivity/calendar";
import { dayInText, longDay, plainInline, timeOf } from "@takenotes/core/productivity/labels";
import { collectTodayTasks, taskKey, withoutRepeats, type TodayTaskItem } from "@takenotes/core/productivity/today";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import type { TaskPlan } from "../hooks/use-task-writes";
import { usePageMemory } from "../hooks/use-page-memory";
import { DayPlan } from "./day-plan";
import { Icon } from "./icons";
import { startTaskDrag } from "./task-drag";
import { displayPath, noteName } from "./types";

export type PageView = "today" | "tasks" | "calendar" | "tags" | "properties" | "collections" | "graph";
export const PAGE_VIEWS: readonly PageView[] = ["today", "tasks", "calendar", "tags", "properties", "collections", "graph"];
export type TodayDaily = { relativePath: string; exists: boolean };

/** One heading row, then the page. `text` keeps lines short, `fill` hands the
 * whole height to columns that scroll on their own. */
export function PageShell({ title, label = title, note, actions, kind, children }: {
  title: string;
  /** Name of the page when the heading says something else, such as a date. */
  label?: string;
  /** Quiet words or a link right after the heading. */
  note?: ReactNode;
  actions?: ReactNode;
  kind?: "text" | "fill";
  children: ReactNode;
}): JSX.Element {
  return (
    <div className={`page-scroll${kind === "fill" ? " page-scroll--fill" : ""}`}>
      <section className={`page${kind ? ` page--${kind}` : ""}`} aria-label={label}>
        <header className="page-h">
          <h1>{title}</h1>
          {note}
          {actions && <div className="page-a">{actions}</div>}
        </header>
        {children}
      </section>
    </div>
  );
}

const TONE = { due: "due", late: "priority", plan: "planned", plain: "neutral" } as const;
type RowChip = { text: string; tone: keyof typeof TONE };

/** One line: time, tick, words, what matters about the date, and the note it lives in. */
function Row({ time, tick, icon, text, done, chips = [], source, draggable, onOpen }: {
  time?: string;
  tick?: () => void;
  icon?: ReactNode;
  text: string;
  done?: boolean;
  chips?: RowChip[];
  source: string;
  draggable?: { relativePath: string; line: number };
  onOpen: () => void;
}): JSX.Element {
  const words = plainInline(text);
  return (
    <li className={`trow${done ? " done" : ""}`} draggable={draggable !== undefined || undefined}
      onDragStart={draggable && ((e: DragEvent) => startTaskDrag(e, draggable.relativePath, draggable.line))}>
      {time !== undefined && <span className="tr-time">{time}</span>}
      {tick ? <Checkbox aria-label={words} checked={done ?? false} onChange={tick} /> : <span className="tr-icon">{icon}</span>}
      <span className="tr-body">
        <span className="tr-text">{words}</span>
        <span className="tr-more">{chips.map((c) => <Chip key={c.text} tone={TONE[c.tone]}>{c.text}</Chip>)}
          <button type="button" className="tr-src" title={`Open ${displayPath(source)}`} aria-label={`Open ${noteName(source)}`} onClick={onOpen}>{noteName(source)}</button>
        </span>
      </span>
    </li>
  );
}

function Group({ name, count, late, children }: { name: string; count?: number; late?: boolean; children: ReactNode }): JSX.Element {
  return (
    <section className="tgroup">
      <h2 className={late ? "late" : ""}>{name} {count !== undefined && <span className="count">{count}</span>}</h2>
      <ul>{children}</ul>
    </section>
  );
}

export function TodayPage({ entries, today, daily, recents, onOpen, onToggle, onPlan, onNewTask, onOpenDaily }: {
  entries: DocumentIndexEntry[];
  today: string;
  daily: TodayDaily;
  recents: string[];
  onOpen: (rel: string, line?: number) => void;
  onToggle: (rel: string, line: number) => void;
  onPlan: (rel: string, line: number, plan: TaskPlan) => void;
  onNewTask: () => void;
  onOpenDaily: () => void;
}): JSX.Element {
  const [planning, setPlanning] = usePageMemory("today.planning", false);
  // Ticked here, so it stays in its place until the page is left.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const groups = useMemo(() => withoutRepeats(collectTodayTasks(entries, today, ticked)), [entries, today, ticked]);
  const events = useMemo(() => collectCalendarRange(entries, today, today)[0]?.events ?? [], [entries, today]);

  const row = (t: TodayTaskItem, more: { time?: string; chips?: RowChip[] }): JSX.Element => (
    <Row key={taskKey(t)} {...more} text={t.description} done={t.completed ?? false} source={t.relativePath}
      tick={() => { setTicked((s) => new Set(s).add(taskKey(t))); onToggle(t.relativePath, t.line); }}
      {...(planning && !t.completed ? { draggable: t } : {})}
      onOpen={() => onOpen(t.relativePath, t.line)} />
  );
  const dueChip = (t: TodayTaskItem): RowChip[] =>
    t.due === undefined ? [] : [{ text: `Due ${dayInText(t.due, today)}`, tone: t.due < today ? "late" : "due" }];
  const planned = [
    ...events.map((e) => ({ at: e.start, el: (
      <Row key={`e:${e.relativePath}`} time={timeOf(e.start) || "All day"} icon={<Icon name="calendar" />} text={e.title}
        source={e.relativePath} onOpen={() => onOpen(e.relativePath)} />) })),
    ...groups.scheduledToday.map((t) => ({ at: t.scheduled ?? "", el: row(t, { time: timeOf(t.scheduled) || "Any time", chips: dueChip(t) }) })),
  ].sort((a, b) => a.at.localeCompare(b.at)).map((r) => r.el);
  const nothing = planned.length + groups.overdue.length + groups.dueToday.length === 0;

  return (
    <PageShell title="Today" kind="text"
      note={<>
        <span className="page-note">{longDay(today)}</span>
        <button type="button" className="linklike page-note" title={displayPath(daily.relativePath)} onClick={onOpenDaily}>
          {daily.exists ? "Open today’s note" : "Create today’s note"}
        </button>
      </>}
      actions={<>
        <Button variant="ghost" aria-pressed={planning} className={planning ? "is-on" : ""} onClick={() => setPlanning(!planning)}>Plan the day</Button>
        <Button onClick={onNewTask}><Icon name="plus" /> New task</Button>
      </>}>
      <div className={planning ? "today today--plan" : "today"}>
        <div>
          {nothing && (
            <EmptyState className="page-empty" title="A clear day" description="Nothing is due and nothing is planned." />
          )}
          {groups.overdue.length > 0 && <Group name="Overdue" count={groups.overdue.length} late>{groups.overdue.map((t) => row(t, { chips: [{ text: `Due ${dayInText(t.due ?? "", today)}`, tone: "late" }] }))}</Group>}
          {planned.length > 0 && <Group name="Planned" count={planned.length}>{planned}</Group>}
          {groups.dueToday.length > 0 && <Group name="Due today" count={groups.dueToday.length}>{groups.dueToday.map((t) => row(t, {}))}</Group>}
          {recents.length > 0 && (
            <Group name="Recent notes">
              {recents.map((r) => {
                const at = displayPath(r).lastIndexOf("/");
                return (
                  <li key={r}><button type="button" className="note-row" title={displayPath(r)} onClick={() => onOpen(r)}>
                    <span>{noteName(r)}</span><small>{at > 0 ? displayPath(r).slice(0, at) : ""}</small>
                  </button></li>
                );
              })}
            </Group>
          )}
        </div>
        {planning && <DayPlan today={today} tasks={groups.scheduledToday} events={events} onPlan={onPlan} onOpen={onOpen} />}
      </div>
    </PageShell>
  );
}

type TaskFilter = "all" | "open" | "done";
const TASK_GROUPS = ["Overdue", "Today", "Upcoming", "No date", "Done"] as const;

export function TasksPage({ entries, today, onOpen, onToggle, onNewTask }: {
  entries: DocumentIndexEntry[];
  today: string;
  onOpen: (rel: string, line?: number) => void;
  onToggle: (rel: string, line: number) => void;
  onNewTask: () => void;
}): JSX.Element {
  const [filter, setFilter] = usePageMemory<TaskFilter>("tasks.filter", "all");
  const [chosen, setFolder] = usePageMemory("tasks.folder", "");
  const all = useMemo(
    () => entries.flatMap((e) => e.tasks.map((t) => ({ ...t, relativePath: e.relativePath }))),
    [entries],
  );
  const folders = useMemo(
    () => [...new Set(all.map((t) => (t.relativePath.includes("/") ? t.relativePath.slice(0, t.relativePath.lastIndexOf("/")) : "")))].filter(Boolean).sort(),
    [all],
  );
  const folder = folders.includes(chosen) ? chosen : "";
  const groupOf = (t: (typeof all)[number]): (typeof TASK_GROUPS)[number] => {
    if (t.completed) return "Done";
    if (t.due && t.due < today) return "Overdue";
    if (t.due === today || t.scheduled?.slice(0, 10) === today) return "Today";
    if (t.due || t.scheduled) return "Upcoming";
    return "No date";
  };
  const chipsOf = (t: (typeof all)[number]): RowChip[] => [
    ...(t.priority ? [{ text: t.priority[0]!.toUpperCase() + t.priority.slice(1), tone: "plain" as const }] : []),
    ...(t.due ? [{ text: `Due ${dayInText(t.due, today)}`, tone: t.completed ? "plain" as const : t.due < today ? "late" as const : t.due === today ? "due" as const : "plain" as const }] : []),
    ...(t.scheduled ? [{ text: `Planned ${[dayInText(t.scheduled.slice(0, 10), today), timeOf(t.scheduled)].filter(Boolean).join(", ")}`, tone: t.completed ? "plain" as const : "plan" as const }] : []),
  ];
  const shown = all.filter((t) =>
    (filter === "all" || (filter === "open" ? !t.completed : t.completed)) &&
    (!folder || t.relativePath.startsWith(`${folder}/`)));
  // The nearest day first; tasks without one keep their place in the note.
  const dayOf = (t: (typeof all)[number]): string => [t.scheduled, t.due].filter((d) => d !== undefined).sort()[0] ?? "";
  return (
    <PageShell title="Tasks" kind="text" actions={<>
      {all.length > 0 && <>
        <Segment label="Which tasks" value={filter} onChange={setFilter} options={[{ id: "all", label: "All" }, { id: "open", label: "Open" }, { id: "done", label: "Done" }]} />
        <Select aria-label="Folder" value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value="">All folders</option>
          {folders.map((f) => <option key={f} value={f}>{f}</option>)}
        </Select>
      </>}
      <Button onClick={onNewTask}><Icon name="plus" /> New task</Button>
    </>}>
      {all.length === 0 && <EmptyState className="page-empty" title="No tasks yet" description="Type [] and a space in any note to make a task, or add one here." />}
      {all.length > 0 && shown.length === 0 && (
        <EmptyState className="page-empty" title={filter === "done" ? "Nothing done yet" : "Nothing to do"} description={folder ? `There are no such tasks in ${folder}.` : "There are no such tasks in your notes."}
          actions={<Button onClick={() => { setFilter("all"); setFolder(""); }}>Show all tasks</Button>} />
      )}
      {TASK_GROUPS.map((g) => {
        const items = shown.filter((t) => groupOf(t) === g).sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
        return items.length > 0 && (
          <Group key={g} name={g} count={items.length} late={g === "Overdue"}>
            {items.map((t) => (
              <Row key={`${t.relativePath}:${t.line}`} text={t.description} done={t.completed} chips={chipsOf(t)} source={t.relativePath}
                tick={() => onToggle(t.relativePath, t.line)} onOpen={() => onOpen(t.relativePath, t.line)} />
            ))}
          </Group>
        );
      })}
    </PageShell>
  );
}
