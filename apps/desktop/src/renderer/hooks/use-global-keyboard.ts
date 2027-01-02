import { useEffect } from "react";
import type { DirectoryEntry } from "@takenotes/contracts/ipc";
import type { CommandId } from "@takenotes/core/commands/registry";
import { commandForKeyEventWithOverrides, isReleasedDefault, type HotkeyOverrides } from "@takenotes/platform";
import type { PlatformState } from "./use-platform";
import type { DocumentsApi } from "./use-documents";
import type { FileTreeApi } from "./use-file-tree";

export type GlobalKeyboardDeps = {
  paletteOpen: boolean;
  platform: PlatformState;
  tree: FileTreeApi;
  docs: DocumentsApi;
  executeCommand: (id: CommandId) => void;
  /** Puts the caret in the open note's name. */
  renameOpenNote: () => void;
  /** Asks first when something in it is not saved. */
  removeEntry: (entry: DirectoryEntry) => void;
  hotkeyOverrides?: HotkeyOverrides;
};

/** App-wide keyboard shortcuts. Reads domain state, dispatches commands —
 * holds no state itself. Re-subscribes when its inputs change (same as the
 * inline version it replaces). */
export function useGlobalKeyboard(deps: GlobalKeyboardDeps): void {
  const { paletteOpen, platform, tree, docs, executeCommand, renameOpenNote, removeEntry, hotkeyOverrides } = deps;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // IME composition owns the keyboard (§49, §154): never fire commands
      // while composing (CJK/Indic), and never steal dead-key sequences.
      if (e.isComposing || e.key === "Process") return;
      const mod = e.ctrlKey || e.metaKey;
      const inField = (t: EventTarget | null): boolean => {
        const el = t as HTMLElement | null;
        return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      };
      // Modal owns the keyboard while open (§54): palette capture-handlers
      // deal with Arrows/Enter/Escape; app shortcuts stay out of the way.
      // Save still works so a quick-open detour never blocks persisting.
      const changed = hotkeyOverrides ?? {};
      const keyCommand = commandForKeyEventWithOverrides(platform.platform, e, changed);
      // A shortcut that was changed or removed is still in the app menu.
      if (!keyCommand && isReleasedDefault(platform.platform, e, changed)) { e.preventDefault(); return; }
      if (paletteOpen) {
        if (keyCommand === "editor.save") { e.preventDefault(); executeCommand("editor.save"); }
        return;
      }
      // While writing, Ctrl+B is bold and nothing else: the editor has
      // already handled the key.
      if (keyCommand === "view.toggleSidebar" && e.defaultPrevented && (e.target as HTMLElement | null)?.closest?.(".cm-editor")) return;
      const inFileList = keyCommand === "tree.rename" || keyCommand === "tree.trash";
      if (keyCommand && !inFileList && (
        keyCommand in changed ||
        keyCommand === "editor.save" ||
        keyCommand === "palette.open" ||
        keyCommand === "quickOpen.open" ||
        keyCommand === "note.new" ||
        keyCommand === "note.close" ||
        keyCommand === "note.reopenClosed" ||
        keyCommand === "search.open" ||
        keyCommand === "editor.find" ||
        keyCommand === "view.toggleSidebar" ||
        keyCommand === "view.toggleRightPanel" ||
        keyCommand === "shortcuts.show" ||
        keyCommand === "view.toggleFocus" ||
        keyCommand === "settings.open" ||
        keyCommand.startsWith("view.tab")
      )) {
        e.preventDefault();
        executeCommand(keyCommand);
        return;
      }
      if (mod && e.key === "Tab" && !((e.shiftKey ? "view.prevTab" : "view.nextTab") in changed)) {
        // Tab cycling stays inside the single editor tab strip.
        e.preventDefault();
        docs.cycleTab(!e.shiftKey);
        return;
      }
      // Tree rename/trash follow platform convention (§43–§44): F2 + Delete
      // on Windows/Linux; Command+Backspace on macOS. Palette + context
      // menu stay universal fallbacks on every OS (§44, §155).
      const isMacTree = platform.platform === "macos";
      const sel = tree.selectedEntry;
      // Deleting needs the keyboard to be in the file list. Anywhere else the
      // same key means something else, and no note may go because of it.
      const inTree = (e.target as HTMLElement | null)?.closest?.('[role="tree"]') != null;
      const renames = keyCommand === "tree.rename";
      const deletes = keyCommand === "tree.trash" || (isMacTree && e.metaKey && e.key === "Backspace" && !("tree.trash" in changed));
      if (renames && (e.target as HTMLElement | null)?.closest?.(".cm-editor, .note-title-input")) {
        e.preventDefault();
        renameOpenNote();
        return;
      }
      if (renames && sel && !inField(e.target)) {
        e.preventDefault();
        tree.beginRename(sel.relativePath);
        return;
      }
      if (deletes && sel && inTree && !inField(e.target)) {
        e.preventDefault();
        removeEntry(sel);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [executeCommand, renameOpenNote, removeEntry, paletteOpen, platform, tree, docs, hotkeyOverrides]);
}
