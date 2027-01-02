import type { CommandScope } from "@takenotes/platform/types";

export type CommandId =
  | "note.new"
  | "note.open"
  | "note.openToday"
  | "note.close"
  | "note.reopenClosed"
  | "workspace.open"
  | "workspace.openWsl"
  | "workspace.switch"
  | "workspace.close"
  | "workspace.refresh"
  | "editor.save"
  | "search.open"
  | "quickOpen.open"
  | "palette.open"
  | "view.toggleSidebar"
  | "view.toggleRightPanel"
  | "folder.new"
  | "tasks.open"
  | "shortcuts.show"
  | "view.toggleFocus"
  | "view.nextTab"
  | "view.prevTab"
  | "view.tab1"
  | "view.tab2"
  | "view.tab3"
  | "view.tab4"
  | "view.tab5"
  | "view.tab6"
  | "view.tab7"
  | "view.tab8"
  | "view.tab9"
  | "settings.open"
  | "app.checkForUpdates"
  | "app.closeWindow"
  | "app.quit"
  | "app.toggleFullscreen"
  | "app.zoomIn"
  | "app.zoomOut"
  | "app.zoomReset"
  | "editor.find"
  | "tree.rename"
  | "tree.trash"
  | "tree.expandAll"
  | "tree.collapseAll"
  | "favorites.addActive"
  | "template.insert"
  | "task.new"
  | "today.open"
  | "calendar.open"
  | "tags.open"
  | "properties.open"
  | "collections.open"
  | "graph.open"
  | "canvas.new"
  | "file.import";

export type CommandDefinition = {
  id: CommandId;
  title: string;
  category: string;
  scope: CommandScope;
  defaultHotkey?: string;
};

export type CommandPredicate<Context> = (context: Context) => boolean;
export type CommandRun<Context> = (context: Context) => Promise<void> | void;

export type Command<Context> = CommandDefinition & {
  when?: CommandPredicate<Context>;
  run?: CommandRun<Context>;
};

export const P1_REQUIRED_COMMAND_IDS: readonly CommandId[] = [
  "note.new",
  "note.open",
  "workspace.open",
  "workspace.switch",
  "workspace.close",
  "editor.save",
  "search.open",
  "quickOpen.open",
  "palette.open",
  "view.toggleSidebar",
  "settings.open",
];

export const COMMAND_DEFINITIONS: readonly CommandDefinition[] = [
  { id: "note.new", title: "New note", category: "Note", scope: "workspace" },
  { id: "note.open", title: "Open a note", category: "Note", scope: "workspace" },
  { id: "note.openToday", title: "Open today’s note", category: "Note", scope: "workspace" },
  { id: "note.close", title: "Close tab", category: "Note", scope: "workspace" },
  { id: "note.reopenClosed", title: "Reopen closed tab", category: "Note", scope: "workspace" },
  { id: "workspace.open", title: "Open a folder…", category: "Workspace", scope: "application" },
  { id: "workspace.openWsl", title: "Open a Linux (WSL) folder…", category: "Workspace", scope: "application" },
  { id: "workspace.switch", title: "Switch workspace", category: "Workspace", scope: "application" },
  { id: "workspace.close", title: "Close workspace", category: "Workspace", scope: "workspace" },
  { id: "workspace.refresh", title: "Read files again", category: "Workspace", scope: "workspace" },
  { id: "editor.save", title: "Save", category: "Editor", scope: "editor" },
  { id: "editor.find", title: "Find in note", category: "Editor", scope: "editor" },
  { id: "search.open", title: "Search all notes", category: "Search", scope: "workspace" },
  { id: "quickOpen.open", title: "Find a note", category: "Navigation", scope: "application" },
  { id: "palette.open", title: "Commands", category: "Navigation", scope: "application" },
  { id: "view.toggleSidebar", title: "Show or hide the sidebar", category: "View", scope: "application" },
  { id: "view.toggleRightPanel", title: "Show or hide the side panel", category: "View", scope: "application" },
  { id: "view.toggleFocus", title: "Focus mode", category: "View", scope: "application" },
  { id: "view.nextTab", title: "Next tab", category: "View", scope: "workspace" },
  { id: "view.prevTab", title: "Previous tab", category: "View", scope: "workspace" },
  { id: "view.tab1", title: "Go to tab 1", category: "View", scope: "workspace" },
  { id: "view.tab2", title: "Go to tab 2", category: "View", scope: "workspace" },
  { id: "view.tab3", title: "Go to tab 3", category: "View", scope: "workspace" },
  { id: "view.tab4", title: "Go to tab 4", category: "View", scope: "workspace" },
  { id: "view.tab5", title: "Go to tab 5", category: "View", scope: "workspace" },
  { id: "view.tab6", title: "Go to tab 6", category: "View", scope: "workspace" },
  { id: "view.tab7", title: "Go to tab 7", category: "View", scope: "workspace" },
  { id: "view.tab8", title: "Go to tab 8", category: "View", scope: "workspace" },
  { id: "view.tab9", title: "Go to tab 9", category: "View", scope: "workspace" },
  { id: "settings.open", title: "Settings", category: "Application", scope: "application" },
  { id: "app.checkForUpdates", title: "Check for updates", category: "Application", scope: "application" },
  { id: "app.closeWindow", title: "Close window", category: "Application", scope: "application" },
  { id: "app.quit", title: "Quit", category: "Application", scope: "application" },
  { id: "app.toggleFullscreen", title: "Full screen", category: "View", scope: "application" },
  { id: "app.zoomIn", title: "Zoom in", category: "View", scope: "application" },
  { id: "app.zoomOut", title: "Zoom out", category: "View", scope: "application" },
  { id: "app.zoomReset", title: "Actual size", category: "View", scope: "application" },
  { id: "tree.rename", title: "Rename note", category: "File Tree", scope: "fileTree" },
  { id: "tree.trash", title: "Delete note", category: "File Tree", scope: "fileTree" },
  { id: "tree.expandAll", title: "Open all folders", category: "File Tree", scope: "workspace" },
  { id: "tree.collapseAll", title: "Close all folders", category: "File Tree", scope: "workspace" },
  { id: "favorites.addActive", title: "Add this note to Favourites", category: "Favorites", scope: "workspace" },
  { id: "template.insert", title: "Insert a template…", category: "Note", scope: "editor" },
  { id: "task.new", title: "New task…", category: "Tasks", scope: "workspace" },
  { id: "folder.new", title: "New folder", category: "File", scope: "workspace" },
  { id: "tasks.open", title: "Tasks", category: "View", scope: "workspace" },
  { id: "shortcuts.show", title: "Keyboard shortcuts", category: "Application", scope: "application" },
  { id: "today.open", title: "Today", category: "View", scope: "workspace" },
  { id: "calendar.open", title: "Calendar", category: "View", scope: "workspace" },
  { id: "tags.open", title: "Tags", category: "View", scope: "workspace" },
  { id: "properties.open", title: "Details", category: "View", scope: "workspace" },
  { id: "collections.open", title: "Collections", category: "View", scope: "workspace" },
  { id: "graph.open", title: "Graph", category: "View", scope: "workspace" },
  { id: "canvas.new", title: "New canvas", category: "Note", scope: "workspace" },
  { id: "file.import", title: "Import notes…", category: "File", scope: "workspace" },
];

export function commandDefinition(id: CommandId): CommandDefinition {
  const found = COMMAND_DEFINITIONS.find((c) => c.id === id);
  if (!found) throw new Error(`Unknown command: ${id}`);
  return found;
}

export class CommandRegistry<Context> {
  private readonly byId = new Map<CommandId, Command<Context>>();
  private readonly order: CommandId[] = [];

  constructor(commands: readonly Command<Context>[] = []) {
    for (const command of commands) this.register(command);
  }

  register(command: Command<Context>): void {
    if (this.byId.has(command.id)) throw new Error(`Duplicate command id: ${command.id}`);
    this.byId.set(command.id, command);
    this.order.push(command.id);
  }

  get(id: CommandId): Command<Context> | undefined {
    return this.byId.get(id);
  }

  list(): Command<Context>[] {
    return this.order.map((id) => this.byId.get(id)!);
  }

  isEnabled(id: CommandId, context: Context): boolean {
    const command = this.byId.get(id);
    if (!command) return false;
    return command.when ? command.when(context) : true;
  }

  async execute(id: CommandId, context: Context): Promise<void> {
    const command = this.byId.get(id);
    if (!command) throw new Error(`Unknown command: ${id}`);
    if (command.when && !command.when(context)) return;
    if (!command.run) throw new Error(`Command has no runner: ${id}`);
    await command.run(context);
  }
}

export function assertUniqueCommandDefinitions(commands: readonly CommandDefinition[] = COMMAND_DEFINITIONS): void {
  const seen = new Set<CommandId>();
  for (const command of commands) {
    if (seen.has(command.id)) throw new Error(`Duplicate command id: ${command.id}`);
    if (!command.title.trim()) throw new Error(`Command ${command.id} has no title.`);
    seen.add(command.id);
  }
}
