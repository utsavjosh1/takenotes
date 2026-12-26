import type { JSX, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { Button, EmptyState, IconButton, Notice } from "@takenotes/ui/dom";
import type { WorkspaceInfo } from "@takenotes/contracts/ipc";
import { shownName } from "@takenotes/core/explorer/sort";
import type { CommandId } from "@takenotes/core/commands/registry";
import type { DocumentsApi } from "../hooks/use-documents";
import type { FavoritesApi } from "../hooks/use-favorites";
import type { FileTreeApi } from "../hooks/use-file-tree";
import type { Notify } from "../hooks/use-notify";
import { workspaceIndex } from "../index/workspace-index";
import { paneDocs, sessionOf } from "../panes";
import { resolveWikilinkTarget } from "../workspace-flows";
import { CanvasEditor, isCanvasPath } from "./canvas";
import { Icon } from "./icons";
import { TabStrip } from "./overlays";
import { PaneView } from "./pane-view";
// NOTE: Single-surface Markdown WYSIWYG (ADR-0015) — the editor surface
// renders Markdown live (marks hidden, tasks as checkboxes, tables,
// callouts, code, and media styled in place) and the doc stays plain
// Markdown. There is no read/edit mode and no toggle.
import { ConflictBanner, DeletedBanner, DisconnectedBanner, ReadOnlyBanner, SaveFailedNotice } from "./trust-ui";
import { editedLabel, fileName, type Settings } from "./types";

type HoverCard = { html: string; fullPath: string; x: number; y: number };

/** The middle column: tabs, notices, and the open note. A page or Settings can take the note's place. */
export function NoteArea({
  workspace, healthError, docs: docsApi, tree: treeApi, favorites: favoritesApi, settings, focusMode, plainDocs, cover,
  shortcut: sc, onActivateTab, onRefresh, onNewNote, requestCloseTab, showTabMenu, showNoteMenu, validateTitle,
  importEditorFiles, followLink, previewForTarget, setHoverCard, clearHover, toast, onOpenTag, onPageView, onLeaveFocus,
}: {
  workspace: WorkspaceInfo;
  healthError: string | null;
  docs: DocumentsApi;
  tree: FileTreeApi;
  favorites: FavoritesApi;
  settings: Settings;
  focusMode: boolean;
  /** Notes shown as plain text, by session. */
  plainDocs: ReadonlySet<string>;
  /** A page or Settings, shown instead of the note. */
  cover: ReactNode;
  shortcut: (id: CommandId) => string;
  onActivateTab: (key: string) => void;
  onRefresh: () => Promise<void>;
  onNewNote: () => void;
  requestCloseTab: (key: string) => void;
  showTabMenu: (key: string, e: ReactMouseEvent) => void;
  showNoteMenu: (key: string, e: ReactMouseEvent) => void;
  validateTitle: (title: string) => string | null;
  importEditorFiles: (files: File[], notePath: string) => Promise<void>;
  followLink: (target: string, fromPath: string) => Promise<void>;
  previewForTarget: (target: string) => { html: string; fullPath: string } | null;
  setHoverCard: (card: HoverCard) => void;
  clearHover: () => void;
  toast: Notify["toast"];
  onOpenTag: (tag: string) => void;
  /** Shows a plain-text note as a page again. */
  onPageView: (session: string) => void;
  onLeaveFocus: () => void;
}): JSX.Element {
  const docs = paneDocs(docsApi.layout);
  const doc = docsApi.activeTab;
  const name = doc ? shownName(fileName(doc.relativePath)) : "";
  const rec = doc ? docsApi.recovery[doc.key] : undefined;
  return (
    <main className="main" id="main-content" tabIndex={-1} aria-label="Editor">
      <section
        className="pane active"
        aria-label="Editor"
        onDragOver={(e) => { if (e.dataTransfer.types.includes("takenotes/rel-path")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } else if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
        onDrop={(e) => {
          const rel = e.dataTransfer.getData("takenotes/rel-path");
          if (rel) {
            e.preventDefault();
            window.dispatchEvent(new CustomEvent("takenotes:insert-link", { detail: rel }));
            return;
          }
          // External files: import + link/embed at the cursor.
          // (The cursor usually sits at the drop point — mousedown
          // precedes drop.) preventDefault blocks CodeMirror's
          // default file-drop handling.
          if (e.dataTransfer.files.length === 0 || !doc) return;
          e.preventDefault();
          void importEditorFiles(Array.from(e.dataTransfer.files), doc.relativePath);
        }}
        onPaste={(e) => {
          // Pasted files (e.g. screenshots) import like drops;
          // plain text paste is untouched.
          const files = e.clipboardData ? Array.from(e.clipboardData.files) : [];
          if (files.length === 0 || !doc) return;
          e.preventDefault();
          void importEditorFiles(files, doc.relativePath);
        }}
      >
        {!focusMode && (
          <TabStrip
            tabs={docs}
            activeKey={cover ? null : docsApi.layout.activeKey}
            onActivate={onActivateTab}
            onClose={(k) => requestCloseTab(k)}
            onContext={(e, k) => showTabMenu(k, e)}
            onReorder={(from, to) => docsApi.reorderTabs(from, to)}
          />
        )}
        {cover ? cover : !doc ? (
          <EmptyState className="pane-empty" title="Choose a note to start writing."
            description={<><kbd className="k">{sc("quickOpen.open")}</kbd> Find a note · <kbd className="k">{sc("note.new")}</kbd> New note</>}
            actions={treeApi.entries.length === 0 && !treeApi.sidebarLoading ? <Button variant="primary" onClick={onNewNote}>Create note</Button> : undefined} />
        ) : doc.loadError ? (
          <EmptyState className="pane-empty" title={`Couldn’t open ${name}`}
            description={`${doc.loadError} Your file is untouched.`}
            actions={<Button onClick={() => requestCloseTab(doc.key)}>Close tab</Button>} />
        ) : isCanvasPath(doc.relativePath) ? (
          <CanvasEditor
            key={sessionOf(doc)}
            docKey={doc.key}
            content={doc.content}
            onEdit={docsApi.onEdit}
            files={treeApi.allFiles.map((f) => f.relativePath)}
            onOpenNote={(rel) => { void docsApi.openFile(rel).then(() => void treeApi.reveal(rel)); }}
          />
        ) : (
          <PaneView
            sessionId={sessionOf(doc)}
            replaced={doc.replaced ?? 0}
            content={doc.content}
            relativePath={doc.relativePath}
            lineNumbers={settings.lineNumbers}
            wordWrap={settings.wordWrap}
            livePreview={settings.livePreview && !plainDocs.has(sessionOf(doc))}
            validateTitle={validateTitle}
            linkFormat={settings.linkFormat}
            useWikilinks={settings.useWikilinks}
            workspaceId={workspace.workspaceId}
            fullWidth={settings.fullWidth}
            inlineTitle={settings.inlineTitle}
            reportCursor
            titleTools={(() => {
              const group = favoritesApi.doc.groups.find((g) => g.entries.some((en) => en.type === "file" && en.target === doc.relativePath));
              const favIndex = group ? group.entries.findIndex((en) => en.type === "file" && en.target === doc.relativePath) : -1;
              return (
                <>
                  <IconButton
                    className={favIndex >= 0 ? "on" : undefined}
                    label={favIndex >= 0 ? "Remove from Favourites" : "Add to Favourites"}
                    aria-pressed={favIndex >= 0}
                    onClick={() => {
                      if (group && favIndex >= 0) void favoritesApi.removeEntry(group.name, favIndex);
                      else void favoritesApi.addEntry(favoritesApi.doc.groups[0]?.name ?? "default", { type: "file", target: doc.relativePath });
                    }}
                  ><Icon name="star" /></IconButton>
                  <IconButton label="More actions for this note" onClick={(e) => showNoteMenu(doc.key, e)}><Icon name="more" /></IconButton>
                </>
              );
            })()}
            meta={(() => {
              const dirName = doc.relativePath.includes("/") ? doc.relativePath.slice(0, doc.relativePath.lastIndexOf("/")) : workspace.displayName;
              const tags = (workspaceIndex.get(workspace.workspaceId, doc.relativePath)?.tags ?? []).slice(0, 6);
              return (
                <>
                  <span dir="auto">{dirName}</span>
                  <i className="sep">·</i>
                  {/* One steady wording while writing; the status bar has the time of the last save. */}
                  <span>{doc.dirty || doc.savedAt ? "Edited today" : editedLabel(treeApi.allFiles.find((f) => f.relativePath === doc.relativePath)?.mtimeMs)}</span>
                  {tags.map((t) => <button key={t} type="button" className="tag" title={`Find notes tagged #${t}`} onClick={() => onOpenTag(t)}>#{t}</button>)}
                </>
              );
            })()}
            plainText={plainDocs.has(sessionOf(doc)) ? (
              <div className="plain-note">
                <span>Plain text. This is exactly what is in the file.</span>
                <Button size="sm" onClick={() => onPageView(sessionOf(doc))}>Back to the page view</Button>
              </div>
            ) : undefined}
            onEdit={docsApi.onEditorEdit}
            onCursor={docsApi.handleCursor}
            onTitleCommit={async (title) => {
              const changed = await docsApi.renameNoteTitle(doc.key, title);
              if (changed) await onRefresh();
              return changed;
            }}
            onOpenWikilink={(target) => {
              const rel = resolveWikilinkTarget(target, treeApi.allFiles.map((f) => f.relativePath));
              // Ctrl/Cmd+click on an unresolved wikilink creates the
              // note (same follow-to-create as the outgoing pane).
              if (rel) void docsApi.openFile(rel).then(() => void treeApi.reveal(rel));
              else if (doc.relativePath) void followLink(target, doc.relativePath);
            }}
            onHoverLink={(target, x, y) => {
              if (!target) { clearHover(); return; }
              const found = previewForTarget(target);
              if (found) setHoverCard({ ...found, x, y });
            }}
          />
        )}
        {/* Notices sit under the note, so the text never moves while someone is
          * writing. They belong to the note: a page or Settings does not show them. */}
        {doc && !cover && (
          <div className="pane-foot">
            {rec && (
              <Notice className="pane-notice" tone="warning" announcement="polite" title="An unsaved draft is available"
                actions={<>
                  <Button onClick={() => docsApi.restoreDraft(doc.key)}>Restore draft</Button>
                  <Button variant="destructive" onClick={() => void docsApi.discardDraft(doc.key)}>Discard draft</Button>
                </>}>
                {rec.diskChanged
                  ? "The note changed since this draft was kept. Choose which version to use."
                  : `Draft from ${new Date(rec.updatedAt).toLocaleString()}. Not saved to file.`}
                {rec.stale ? " This draft is over 30 days old." : ""}
              </Notice>
            )}
            {doc.deleted ? (
              <DeletedBanner onSaveAsNew={() => void docsApi.copyToNewNote(doc.key)}
                onRestore={() => void docsApi.restoreDeleted(doc.key)} onClose={() => requestCloseTab(doc.key)} />
            ) : doc.conflict ? (
              <ConflictBanner onCompare={() => void docsApi.openCompare(doc.key)}
                onKeepMine={() => void docsApi.keepMyVersion(doc.key)} onUseOther={() => void docsApi.reloadFromDisk(doc.key)} />
            ) : doc.readOnly ? (
              <ReadOnlyBanner onCopy={() => void docsApi.copyToNewNote(doc.key)} />
            ) : null}
            {doc.saveError && (
              <SaveFailedNotice failure={doc.saveError} busy={doc.saving}
                onRetry={() => void docsApi.save(doc.key)}
                onCopy={() => void docsApi.copyToNewNote(doc.key)}
                onCopyText={() => { void navigator.clipboard.writeText(doc.content); toast("Text copied."); }} />
            )}
          </div>
        )}
      </section>
      {healthError && (
        <DisconnectedBanner detail={healthError}
          onCopyDetails={() => { void navigator.clipboard.writeText(healthError); toast("Details copied."); }}
          onReconnect={() => void onRefresh()} />
      )}
      {focusMode && <div className="focus-foot"><Button size="sm" variant="ghost" onClick={onLeaveFocus}>Esc to leave focus mode</Button></div>}
    </main>
  );
}
