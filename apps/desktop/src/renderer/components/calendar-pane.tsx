import { useMemo, useState, type JSX } from "react";
import { Button, IconButton, Segment } from "@takenotes/ui/dom";
import {
  addDays, collectCalendarRange, rangeForMode, weekRange, type CalendarDay, type CalendarMode,
} from "@takenotes/core/productivity/calendar";
import { longDay, rangeLabel } from "@takenotes/core/productivity/labels";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import { usePageMemory } from "../hooks/use-page-memory";
import type { TaskPlan } from "../hooks/use-task-writes";
import { HourGrid, itemsOf, DayItem } from "./hour-grid";
import { Icon } from "./icons";
import { PageShell } from "./pages";
import { dropTarget } from "./task-drag";

/** The same day another month, or that month's last day when it is shorter. */
function shiftMonth(anchor: string, delta: number): string {
  const [y, m, d] = anchor.split("-").map(Number);
  const last = new Date(y!, m! + delta, 0).getDate();
  const target = new Date(y!, m! - 1 + delta, Math.min(d!, last), 12);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`;
}

/** What fits in a month cell; the rest is one press away, in the day. */
const MONTH_VISIBLE = 3;

/** Notes marked as events, and tasks with a planned day. Dragging a task
 * changes only when it is planned, never when it is due. */
export function CalendarPage({ entries, today, onOpen, onPlan, onMove }: {
  entries: DocumentIndexEntry[];
  today: string;
  onOpen: (relativePath: string, line?: number) => void;
  /** A drop on an hour, or on "Any time". */
  onPlan: (relativePath: string, line: number, plan: TaskPlan) => void;
  /** A drop on a day of the month: the time of day stays. */
  onMove: (relativePath: string, line: number, date: string) => void;
}): JSX.Element {
  const [mode, setMode] = usePageMemory<CalendarMode>("calendar.mode", "week");
  const [anchor, setAnchor] = usePageMemory("calendar.anchor", today);
  const range = rangeForMode(mode, anchor);
  // A month is drawn in whole weeks, so it also shows a few days around it.
  const from = mode === "month" ? weekRange(range.start).start : range.start;
  const till = mode === "month" ? weekRange(range.end).end : range.end;
  const days = useMemo(() => collectCalendarRange(entries, from, till), [entries, from, till]);
  const shift = (by: number): void => setAnchor(mode === "month" ? shiftMonth(anchor, by) : addDays(anchor, mode === "week" ? by * 7 : by));
  const openDay = (date: string): void => { setAnchor(date); setMode("day"); };
  const unit = mode === "day" ? "day" : mode === "week" ? "week" : "month";

  return (
    <PageShell title={rangeLabel(mode, range.start, range.end)} label="Calendar" actions={<>
      <span className="page-step">
        <IconButton label={`Previous ${unit}`} onClick={() => shift(-1)}><Icon name="chevronRight" className="flip" /></IconButton>
        <Button disabled={today >= range.start && today <= range.end} onClick={() => setAnchor(today)}>Today</Button>
        <IconButton label={`Next ${unit}`} onClick={() => shift(1)}><Icon name="chevronRight" /></IconButton>
      </span>
      <Segment label="Show" value={mode} onChange={setMode} options={[{ id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "month", label: "Month" }]} />
    </>}>
      {mode === "month" ? (
        <div className="month">
          {days.slice(0, 7).map((d) => (
            <span key={d.date} className="month-name" aria-hidden="true">{new Date(`${d.date}T12:00`).toLocaleDateString(undefined, { weekday: "short" })}</span>
          ))}
          {days.map((d) => (
            <MonthDay key={d.date} day={d} today={today} outside={d.date < range.start || d.date > range.end}
              onOpenDay={() => openDay(d.date)} onOpen={onOpen} onMove={onMove} />
          ))}
        </div>
      ) : (
        <HourGrid days={days} today={today} onOpen={onOpen} onPlan={onPlan} {...(mode === "week" ? { onOpenDay: openDay } : {})} />
      )}
    </PageShell>
  );
}

function MonthDay({ day, today, outside, onOpenDay, onOpen, onMove }: {
  day: CalendarDay;
  today: string;
  outside: boolean;
  onOpenDay: () => void;
  onOpen: (relativePath: string, line?: number) => void;
  onMove: (relativePath: string, line: number, date: string) => void;
}): JSX.Element {
  const [over, setOver] = useState(false);
  const items = useMemo(() => itemsOf(day), [day]);
  const more = items.length - MONTH_VISIBLE;
  const isToday = day.date === today;
  return (
    <div className={`month-day${outside ? " is-outside" : ""}${over ? " is-over" : ""}`} {...dropTarget(setOver, (t) => onMove(t.relativePath, t.line, day.date))}>
      <button type="button" className={`month-num${isToday ? " is-today" : ""}`} aria-current={isToday ? "date" : undefined}
        aria-label={`Open ${longDay(day.date)}${items.length ? `, ${items.length} planned` : ""}`} onClick={onOpenDay}>{Number(day.date.slice(8))}</button>
      {items.slice(0, MONTH_VISIBLE).map((it) => <DayItem key={it.key} item={it} today={today} onOpen={onOpen} />)}
      {more > 0 && <button type="button" className="more" aria-label={`${more} more on ${longDay(day.date)}`} onClick={onOpenDay}>{more} more</button>}
    </div>
  );
}
