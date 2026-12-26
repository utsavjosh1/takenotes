import type { JSX } from "react";
import { Skeleton } from "@takenotes/ui/dom";
import type { CommandId } from "@takenotes/core/commands/registry";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import type { Edge } from "@takenotes/core/index/edges";
import type { PropertyRegistry } from "@takenotes/core/index/properties";
import type { CollectionsApi } from "../hooks/use-collections";
import type { TaskPlan } from "../hooks/use-task-writes";
import { CalendarPage } from "./calendar-pane";
import { CollectionsPage } from "./collections";
import { GraphPage } from "./graph";
import { PageShell, TasksPage, TodayPage, type PageView, type TodayDaily } from "./pages";
import { DetailsPage } from "./properties-view";
import { TagsPage } from "./tags";

export type LinkGraph = { entries: DocumentIndexEntry[]; edges: Edge[] };

/** What fills the note column when a page is open. */
export function PageBody({
  page, linkGraph, today, daily, recents, activePath, propertyRegistry, renamingProp, collections, executeCommand, onLeavePage,
  onOpen, onTickTask, onPlanTask, onMoveTask, onRenameProperty, runSearch,
}: {
  page: PageView;
  linkGraph: LinkGraph | null;
  today: string;
  daily: TodayDaily;
  recents: string[];
  activePath: string | null;
  propertyRegistry: PropertyRegistry;
  renamingProp: boolean;
  collections: CollectionsApi;
  executeCommand: (id: CommandId) => void;
  onLeavePage: () => void;
  onOpen: (rel: string, line?: number) => void;
  onTickTask: (rel: string, line: number) => Promise<void>;
  onPlanTask: (rel: string, line: number, plan: TaskPlan) => Promise<void>;
  onMoveTask: (rel: string, line: number, date: string) => Promise<void>;
  onRenameProperty: (from: string, to: string) => Promise<void>;
  runSearch: (query: string) => void;
}): JSX.Element {
  if (!linkGraph) return <PageShell title="One moment"><Skeleton label="Reading your notes" /></PageShell>;
  const { entries, edges } = linkGraph;
  const open = (rel: string): void => onOpen(rel);
  const newTask = (): void => executeCommand("task.new");
  const newNote = (): void => { onLeavePage(); executeCommand("note.new"); };
  switch (page) {
    case "today":
      return <TodayPage entries={entries} today={today} daily={daily} recents={recents} onOpen={onOpen}
        onToggle={(rel, line) => void onTickTask(rel, line)} onPlan={(rel, line, plan) => void onPlanTask(rel, line, plan)}
        onNewTask={newTask} onOpenDaily={() => { onLeavePage(); executeCommand("note.openToday"); }} />;
    case "tasks":
      return <TasksPage entries={entries} today={today} onOpen={onOpen} onToggle={(rel, line) => void onTickTask(rel, line)} onNewTask={newTask} />;
    case "calendar":
      return <CalendarPage entries={entries} today={today} onOpen={onOpen}
        onPlan={(rel, line, plan) => void onPlanTask(rel, line, plan)} onMove={(rel, line, date) => void onMoveTask(rel, line, date)} />;
    case "tags":
      return <TagsPage entries={entries} today={today} onOpen={open} runSearch={runSearch} onNewNote={newNote} />;
    case "collections":
      return <CollectionsPage collections={collections} entries={entries} today={today} onOpen={open} runSearch={runSearch} />;
    case "graph":
      return <GraphPage entries={entries} edges={edges} activePath={activePath} onOpen={open} />;
    default:
      return <DetailsPage entries={entries} registry={propertyRegistry} onOpen={open} runSearch={runSearch} onRename={onRenameProperty} renaming={renamingProp} onNewNote={newNote} />;
  }
}
