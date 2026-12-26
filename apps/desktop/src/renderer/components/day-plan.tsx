import { useMemo, useState, type JSX } from "react";
import type { CalendarEventItem } from "@takenotes/core/productivity/calendar";
import type { TodayTaskItem } from "@takenotes/core/productivity/today";
import type { TaskPlan } from "../hooks/use-task-writes";
import { HourGrid } from "./hour-grid";
import { dropTarget } from "./task-drag";

/** The hours of today beside the list: drag a task onto an hour to plan it. */
export function DayPlan({ today, tasks, events, onPlan, onOpen }: {
  today: string;
  tasks: TodayTaskItem[];
  events: CalendarEventItem[];
  onPlan: (rel: string, line: number, plan: TaskPlan) => void;
  onOpen: (rel: string, line?: number) => void;
}): JSX.Element {
  const [over, setOver] = useState(false);
  const days = useMemo(() => [{
    date: today, events,
    tasks: tasks.filter((t) => !t.completed && t.scheduled !== undefined).map((t) => ({ ...t, scheduled: t.scheduled!, scheduledDate: today })),
  }], [today, tasks, events]);
  return (
    <aside className="day-plan" aria-label="Plan for today">
      <p className="hint">Drag a task onto an hour. Its due date stays the same.</p>
      <HourGrid days={days} today={today} onOpen={onOpen} onPlan={onPlan} />
      <p className={`day-plan-off${over ? " is-over" : ""}`} {...dropTarget(setOver, (t) => onPlan(t.relativePath, t.line, null))}>Drop here to take a task off the plan</p>
    </aside>
  );
}
