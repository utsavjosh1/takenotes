import type { DragEvent } from "react";

/** What a dragged task carries between Today, the day plan and the calendar. */
const TYPE = "application/x-takenotes-task";
export type DraggedTask = { relativePath: string; line: number };

export function startTaskDrag(e: DragEvent, relativePath: string, line: number): void {
  e.dataTransfer.setData(TYPE, JSON.stringify({ relativePath, line }));
  e.dataTransfer.effectAllowed = "move";
}

export function readTaskDrag(e: DragEvent): DraggedTask | null {
  try {
    const t = JSON.parse(e.dataTransfer.getData(TYPE)) as Partial<DraggedTask>;
    return typeof t.relativePath === "string" && typeof t.line === "number" ? { relativePath: t.relativePath, line: t.line } : null;
  } catch {
    return null;
  }
}

/** Handlers for a place that takes a task. `over` marks it while one hovers. */
export function dropTarget(setOver: (over: boolean) => void, onDrop: (task: DraggedTask, e: DragEvent) => void): {
  onDragOver: (e: DragEvent) => void; onDragLeave: () => void; onDrop: (e: DragEvent) => void;
} {
  return {
    onDragOver: (e) => {
      if (!e.dataTransfer.types.includes(TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e) => {
      e.preventDefault();
      setOver(false);
      const task = readTaskDrag(e);
      if (task) onDrop(task, e);
    },
  };
}
