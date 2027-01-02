/** Days side by side, each with a place for things without a time and one row
 * per hour. Used by the calendar's day and week, and by the plan on Today. */
import { useEffect, useMemo, useState, type CSSProperties, type JSX } from "react";
import { placeTimed, type CalendarDay } from "@takenotes/core/productivity/calendar";
import { dayInText, longDay, plainInline, timeOf } from "@takenotes/core/productivity/labels";
import type { TaskPlan } from "../hooks/use-task-writes";
import { dropTarget, startTaskDrag } from "./task-drag";
import { appZoom, displayPath, noteName } from "./types";

export type CalendarItem = {
  key: string;
  text: string;
  start: string;
  end?: string;
  /** Tasks can be dragged and carry a line; events are whole notes. */
  line?: number;
  relativePath: string;
  due?: string;
};

export function itemsOf(day: CalendarDay): CalendarItem[] {
  return [
    ...day.events.map((e) => ({ key: `e:${e.relativePath}`, text: plainInline(e.title), start: e.start, ...(e.end ? { end: e.end } : {}), relativePath: e.relativePath })),
    ...day.tasks.map((t) => ({ key: `t:${t.relativePath}:${t.line}`, text: plainInline(t.description), start: t.scheduled, line: t.line, relativePath: t.relativePath, ...(t.due ? { due: t.due } : {}) })),
  ].sort((a, b) => timeOf(a.start).localeCompare(timeOf(b.start)));
}

/** One event or task as a small bar. */
export function DayItem({ item, today, style, onOpen }: { item: CalendarItem; today: string; style?: CSSProperties; onOpen: (rel: string, line?: number) => void }): JSX.Element {
  const time = [timeOf(item.start), timeOf(item.end)].filter(Boolean).join(" to ");
  const about = [item.text, time, item.due ? `due ${dayInText(item.due, today)}` : "", `in ${noteName(item.relativePath)}`].filter(Boolean).join(", ");
  const line = item.line;
  return (
    <button type="button" className={`pill${line === undefined ? " pill--event" : ""}`} style={style} title={`${about}\n${displayPath(item.relativePath)}`}
      aria-label={`${line === undefined ? "Event" : "Task"}: ${about}`}
      draggable={line !== undefined} onDragStart={(e) => { if (line !== undefined) startTaskDrag(e, item.relativePath, line); }}
      onClick={() => onOpen(item.relativePath, line)}><span>{item.text}</span></button>
  );
}

/** Minutes since midnight, once a minute, so the line for now moves. */
function useNow(): number {
  const read = (): number => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const [now, setNow] = useState(read);
  useEffect(() => {
    const id = setInterval(() => setNow(read()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const HOUR = 48;

export function HourGrid({ days, today, onOpenDay, onOpen, onPlan }: {
  days: CalendarDay[];
  today: string;
  /** Makes the day names buttons. Leave out for a single day. */
  onOpenDay?: (date: string) => void;
  onOpen: (rel: string, line?: number) => void;
  onPlan: (rel: string, line: number, plan: TaskPlan) => void;
}): JSX.Element {
  const now = useNow();
  const cells = useMemo(() => days.map((d) => {
    const items = itemsOf(d);
    const timed = items.filter((i) => timeOf(i.start) !== "");
    return {
      date: d.date, any: items.filter((i) => timeOf(i.start) === ""), timed,
      at: placeTimed(timed.map((i) => ({ start: i.start, ...(i.end ? { end: i.end } : {}), task: i.line !== undefined }))),
    };
  }), [days]);
  const spans = cells.flatMap((c) => c.at);
  // Working hours, stretched when something sits earlier or later.
  const first = Math.min(8, ...spans.map((s) => Math.floor(s.from / 60)));
  const last = Math.min(24, Math.max(19, ...spans.map((s) => Math.ceil((s.from + s.minutes) / 60))));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const y = (minutes: number): number => ((minutes - first * 60) / 60) * HOUR;

  return (
    <div className="hours" style={{ "--days": days.length, "--hour": `${HOUR}px` } as CSSProperties}>
      {onOpenDay && (
        <div className="hours-row hours-names">
          <span />
          {days.map((d) => { const short = new Date(`${d.date}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric" }); return (
            <button key={d.date} type="button" className={`hours-name${d.date === today ? " is-today" : ""}`} aria-current={d.date === today ? "date" : undefined}
              aria-label={`${short}. Open ${longDay(d.date)}`} title="Open this day" onClick={() => onOpenDay(d.date)}>
              {short}
            </button>
          ); })}
        </div>
      )}
      <div className="hours-row hours-any">
        <span className="hours-label">Any time</span>
        {cells.map((c) => <AnyTime key={c.date} date={c.date} items={c.any} today={today} onOpen={onOpen} onPlan={onPlan} />)}
      </div>
      <div className="hours-row" style={{ blockSize: hours.length * HOUR }}>
        <div className="hours-scale" aria-hidden="true">
          {hours.slice(1).map((h) => <span key={h} style={{ top: y(h * 60) }}>{`${String(h).padStart(2, "0")}:00`}</span>)}
        </div>
        {cells.map((c) => (
          <DayColumn key={c.date} first={first} onPlanAt={(t, hour) => onPlan(t.relativePath, t.line, { date: c.date, hour })}>
            {c.timed.map((it, i) => {
              const p = c.at[i]!;
              return <DayItem key={it.key} item={it} today={today} onOpen={onOpen} style={{
                top: y(p.from), blockSize: (Math.min(p.minutes, last * 60 - p.from) / 60) * HOUR - 2,
                insetInlineStart: `${(p.column / p.columns) * 100}%`, inlineSize: `calc(${100 / p.columns}% - 4px)`,
              }} />;
            })}
            {c.date === today && now >= first * 60 && now <= last * 60 && <span className="hours-now" aria-hidden="true" style={{ top: y(now) }} />}
          </DayColumn>
        ))}
      </div>
    </div>
  );
}

function AnyTime({ date, items, today, onOpen, onPlan }: {
  date: string; items: CalendarItem[]; today: string;
  onOpen: (rel: string, line?: number) => void;
  onPlan: (rel: string, line: number, plan: TaskPlan) => void;
}): JSX.Element {
  const [over, setOver] = useState(false);
  const [all, setAll] = useState(false);
  const FEW = 4;
  return (
    <div className={`hours-cell${over ? " is-over" : ""}`} {...dropTarget(setOver, (t) => onPlan(t.relativePath, t.line, { date }))}>
      {(all ? items : items.slice(0, FEW)).map((it) => <DayItem key={it.key} item={it} today={today} onOpen={onOpen} />)}
      {items.length > FEW && <button type="button" className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : `${items.length - FEW} more`}</button>}
    </div>
  );
}

function DayColumn({ first, onPlanAt, children }: {
  first: number;
  onPlanAt: (task: { relativePath: string; line: number }, hour: number) => void;
  children: React.ReactNode;
}): JSX.Element {
  const [over, setOver] = useState<number | null>(null);
  const hourAt = (e: React.DragEvent): number => {
    const top = e.currentTarget.getBoundingClientRect().top;
    return Math.min(23, Math.max(0, first + Math.floor((e.clientY - top) / (HOUR * appZoom()))));
  };
  const target = dropTarget((on) => { if (!on) setOver(null); }, (t, e) => onPlanAt(t, hourAt(e)));
  return (
    <div className="hours-day" {...target} onDragOver={(e) => { target.onDragOver(e); if (e.defaultPrevented) setOver(hourAt(e)); }}>
      {over !== null && <span className="hours-over" aria-hidden="true" style={{ top: (over - first) * HOUR }} />}
      {children}
    </div>
  );
}
