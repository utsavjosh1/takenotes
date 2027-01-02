/** Today view query (filesystem-first, no database).
 *
 * Pure derivation over document index entries: overdue + due-today tasks
 * (by `@due`) plus today's time blocks (by `@scheduled`). Completed
 * checkboxes never appear. The caller injects `today` as `YYYY-MM-DD`, so
 * production passes the local calendar date while tests pass a fake clock.
 */

import { assertDailyDate } from "./daily.js";
import type { DocumentIndexEntry } from "../index/document.js";

export type TodayTaskItem = {
  relativePath: string;
  /** 1-based file line of the task. */
  line: number;
  description: string;
  due?: string;
  scheduled?: string;
  /** Ticked, and only here because the caller asked to keep it. */
  completed?: true;
};

export type TodayGroups = {
  overdue: TodayTaskItem[];
  dueToday: TodayTaskItem[];
  scheduledToday: TodayTaskItem[];
};

function byDueThenPath(a: TodayTaskItem, b: TodayTaskItem): number {
  if ((a.due ?? "") !== (b.due ?? "")) return (a.due ?? "").localeCompare(b.due ?? "");
  if (a.relativePath !== b.relativePath) return a.relativePath.localeCompare(b.relativePath);
  return a.line - b.line;
}

function byScheduledThenPath(a: TodayTaskItem, b: TodayTaskItem): number {
  if ((a.scheduled ?? "") !== (b.scheduled ?? "")) return (a.scheduled ?? "").localeCompare(b.scheduled ?? "");
  if (a.relativePath !== b.relativePath) return a.relativePath.localeCompare(b.relativePath);
  return a.line - b.line;
}

/** Names one task for as long as its note does not change above it. */
export function taskKey(t: { relativePath: string; line: number; description: string }): string {
  return `${t.relativePath}:${t.line}:${t.description}`;
}

/** Group incomplete tasks around `today` (`YYYY-MM-DD`). Throws on a bad date.
 * A ticked task stays in its place when its `taskKey` is in `keep`, so a tick
 * made by mistake can be taken back on the spot. */
export function collectTodayTasks(entries: DocumentIndexEntry[], today: string, keep?: ReadonlySet<string>): TodayGroups {
  if (!assertDailyDate(today)) throw new Error("Today must be YYYY-MM-DD.");
  const groups: TodayGroups = { overdue: [], dueToday: [], scheduledToday: [] };
  for (const entry of entries) {
    for (const task of entry.tasks) {
      if (task.completed && !keep?.has(taskKey({ relativePath: entry.relativePath, line: task.line, description: task.description }))) continue;
      const item: TodayTaskItem = {
        relativePath: entry.relativePath,
        line: task.line,
        description: task.description,
        ...(task.due === undefined ? {} : { due: task.due }),
        ...(task.scheduled === undefined ? {} : { scheduled: task.scheduled }),
        ...(task.completed ? { completed: true as const } : {}),
      };
      if (task.due !== undefined) {
        if (task.due < today) groups.overdue.push(item);
        else if (task.due === today) groups.dueToday.push(item);
      }
      if (task.scheduled !== undefined && task.scheduled.slice(0, 10) === today) {
        groups.scheduledToday.push(item);
      }
    }
  }
  groups.overdue.sort(byDueThenPath);
  groups.dueToday.sort(byDueThenPath);
  groups.scheduledToday.sort(byScheduledThenPath);
  return groups;
}

/** The same groups with every task in one place only: planned for today wins
 * over its due date. */
export function withoutRepeats(groups: TodayGroups): TodayGroups {
  const planned = new Set(groups.scheduledToday.map(taskKey));
  const rest = (list: TodayTaskItem[]): TodayTaskItem[] => list.filter((t) => !planned.has(taskKey(t)));
  return { overdue: rest(groups.overdue), dueToday: rest(groups.dueToday), scheduledToday: groups.scheduledToday };
}
