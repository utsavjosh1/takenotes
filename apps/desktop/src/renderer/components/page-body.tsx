import type { JSX } from "react";
import type { CommandId } from "@takenotes/core/commands/registry";
import type { DocumentIndexEntry } from "@takenotes/core/index/document";
import type { Edge } from "@takenotes/core/index/edges";
import type { PropertyRegistry } from "@takenotes/core/index/properties";
import type { collectTodayTasks } from "@takenotes/core/productivity/today";
import type { CollectionsApi } from "../hooks/use-collections";
import { CalendarPane } from "./calendar-pane";
import { CollectionsPane } from "./collections";
import { GraphPane } from "./graph";
import { PageShell, TasksPage, TodayPage, type PageView } from "./pages";
import { PropertiesPane } from "./properties-view";
import { TagsPane } from "./tags";
import type { TodayDaily } from "./today-pane";

export type TodayGroups = {
  today: string;
  groups: ReturnType<typeof collectTodayTasks>;
  daily: TodayDaily;
  recents: string[];
};
export type LinkGraph = { entries: DocumentIndexEntry[]; edges: Edge[] };

/** What fills the note column when a page is open: Today, Tasks, Calendar, Tags, Collections, Graph, Details. */
export function PageBody({
  page: v, entries: phase3Entries, linkGraph, todayGroups, todayKey, activePath, activeEntry: activeIndexEntry,
  propertyRegistry, renamingProp, collections: collectionsApi, executeCommand, onLeavePage, onOpen: openFromPage,
  onTickTask: toggleTask, onScheduleTask: scheduleTaskAt, onRescheduleTask: rescheduleTask,
  onRenameProperty: renamePropertyEverywhere, runSearch: runSearchQuery,
}: {
  page: PageView;
  entries: DocumentIndexEntry[] | null;
  linkGraph: LinkGraph | null;
  todayGroups: TodayGroups | null;
  todayKey: string;
  activePath: string | null;
  activeEntry: DocumentIndexEntry | null;
  propertyRegistry: PropertyRegistry;
  renamingProp: boolean;
  collections: CollectionsApi;
  executeCommand: (id: CommandId) => void;
  onLeavePage: () => void;
  onOpen: (rel: string, line?: number) => void;
  onTickTask: (rel: string, line: number) => Promise<void>;
  onScheduleTask: (rel: string, line: number, hour: number | null) => Promise<void>;
  onRescheduleTask: (rel: string, line: number, targetDate: string) => Promise<void>;
  onRenameProperty: (from: string, to: string) => Promise<void>;
  runSearch: (query: string) => void;
}): JSX.Element {
    const noIndex = <PageShell view={v}><p className="muted">No workspace index yet.</p></PageShell>;
    if (v === "today") {
      return todayGroups ? (
        <TodayPage
          groups={todayGroups.groups}
          today={todayGroups.today}
          daily={todayGroups.daily}
          recents={todayGroups.recents}
          onOpen={openFromPage}
          onToggle={(rel, line) => void toggleTask(rel, line)}
          onSchedule={(rel, line, hour) => void scheduleTaskAt(rel, line, hour)}
          onNewNote={() => executeCommand("note.new")}
          onNewTask={() => executeCommand("task.new")}
          onOpenDaily={() => { onLeavePage(); executeCommand("note.openToday"); }}
        />
      ) : noIndex;
    }
    if (v === "tasks") return <TasksPage entries={phase3Entries} today={todayKey} onOpen={openFromPage} onToggle={(rel, line) => void toggleTask(rel, line)} />;
    if (v === "calendar") {
      return todayGroups && linkGraph ? (
        <PageShell view={v}>
          <CalendarPane
            entries={linkGraph.entries}
            today={todayGroups.today}
            onOpenTask={(rel, line) => openFromPage(rel, line)}
            onOpenNote={(rel) => openFromPage(rel)}
            onReschedule={(rel, line, targetDate) => void rescheduleTask(rel, line, targetDate)}
          />
        </PageShell>
      ) : noIndex;
    }
    if (v === "tags") return <PageShell view={v}><TagsPane entries={phase3Entries} runSearch={runSearchQuery} /></PageShell>;
    if (v === "properties") {
      return (
        <PageShell view={v}>
          <PropertiesPane
            activeEntry={activeIndexEntry}
            entries={phase3Entries}
            registry={propertyRegistry}
            runSearch={runSearchQuery}
            onRename={(a, b) => renamePropertyEverywhere(a, b)}
            renaming={renamingProp}
          />
        </PageShell>
      );
    }
    if (v === "collections") {
      return (
        <PageShell view={v}>
          <CollectionsPane collections={collectionsApi} entries={phase3Entries} onOpen={(rel) => openFromPage(rel)} runSearch={runSearchQuery} />
        </PageShell>
      );
    }
    return linkGraph ? (
      <PageShell view={v}>
        <GraphPane
          entries={linkGraph.entries}
          edges={linkGraph.edges}
          activePath={activePath}
          onOpen={(rel) => openFromPage(rel)}
        />
      </PageShell>
    ) : noIndex;
}
