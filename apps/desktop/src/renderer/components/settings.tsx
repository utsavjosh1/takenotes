import type { JSX } from "react";
import { trashName } from "@takenotes/platform/filesystem";
import { moveRovingIndex } from "@takenotes/ui";
import { Button, IconButton, Input, Segment, Select, SettingRow, Switch, type SettingControlProps } from "@takenotes/ui/dom";
import type { TakeNotesApi } from "../../preload/index";
import type { Settings } from "./types";
import type { HotkeysApi } from "../hooks/use-hotkeys";
import lockupDarkUrl from "../assets/brand/takenotes-lockup-dark.svg";
import lockupLightUrl from "../assets/brand/takenotes-lockup-light.svg";
import type { PlatformState } from "../hooks/use-platform";
import { AgentSettings } from "./agent-settings";
import { Icon } from "./icons";
import { ShortcutSettings } from "./shortcut-settings";

const TABS = ["General", "Editor", "Appearance", "Hotkeys", "Files & links", "Daily notes & templates", "Agents (MCP)", "Updates", "About"] as const;
export type SettingsTab = (typeof TABS)[number];
const tabId = (t: SettingsTab): string => `settings-tab-${TABS.indexOf(t)}`;

/** The sections, in the place of the file list while Settings is open. */
export function SettingsNav({ tab, onTab, width }: { tab: SettingsTab; onTab: (t: SettingsTab) => void; width: number }): JSX.Element {
  return (
    <aside className="sidebar" style={{ width }} aria-label="Settings">
      <div className="sidebar-head"><h2 className="sidebar-title">Settings</h2></div>
      {/* Arrows, Home and End move and choose, as in every other list of tabs. */}
      <nav
        className="settings-nav"
        role="tablist"
        aria-label="Settings sections"
        aria-orientation="vertical"
        onKeyDown={(e) => {
          const next = moveRovingIndex(TABS.indexOf(tab), TABS.length, e.key, "vertical");
          if (next === null) return;
          e.preventDefault();
          onTab(TABS[next]!);
          document.getElementById(tabId(TABS[next]!))?.focus();
        }}
      >
        {TABS.map((t) => (
          <button key={t} id={tabId(t)} role="tab" aria-selected={tab === t} aria-controls="settings-panel" tabIndex={tab === t ? 0 : -1}
            className={tab === t ? "active" : ""} onClick={() => onTab(t)}>{t}</button>
        ))}
      </nav>
    </aside>
  );
}

export function SettingsPage({ tab, onTab, compact, settings, onChange, version, platform, hotkeys, updateReady, onCheckUpdates, mcp, onCopy, onClose }: {
  tab: SettingsTab;
  onTab: (t: SettingsTab) => void;
  /** Narrow window: the sections are a list above the page. */
  compact: boolean;
  settings: Settings;
  onChange: (s: Settings) => void;
  version: string;
  platform: PlatformState;
  hotkeys: HotkeysApi;
  /** A newer version that was found, or null. */
  updateReady: string | null;
  onCheckUpdates: () => void;
  mcp: TakeNotesApi["mcp"] | undefined;
  onCopy: (text: string) => void;
  onClose: () => void;
}): JSX.Element {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]): void => onChange({ ...settings, [k]: v });
  const toggle = (k: { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]) =>
    (control: SettingControlProps): JSX.Element => <Switch {...control} checked={settings[k]} onChange={(e) => set(k, e.target.checked)} />;
  const zoom = (step: number): void => set("zoomLevel", Math.round((settings.zoomLevel + step) * 10) / 10);
  const trash = trashName(platform.platform);
  const folderUsed = settings.attachmentLocation === "folder" || settings.attachmentLocation === "subfolder";
  return (
    <div className="page-scroll">
      <div className="page settings">
        <header className="page-h">
          <h1 className={compact ? "ui-visually-hidden" : undefined}>{tab}</h1>
          {compact && (
            <div className="settings-pick">
              <Select aria-label="Settings section" value={tab} onChange={(e) => onTab(e.target.value as SettingsTab)}>
                {TABS.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </div>
          )}
          <div className="page-a"><Button onClick={onClose}>Done</Button></div>
        </header>
        <div id="settings-panel" {...(compact ? {} : { role: "tabpanel", "aria-labelledby": tabId(tab) })}>
          {tab === "General" && (<>
            <SettingRow label={`Ask before moving to the ${trash}`} description={`You can get a note back from the ${trash}. A folder with something in it always asks.`}>{toggle("confirmTrash")}</SettingRow>
            <SettingRow label="Icon strip" description="The places on the left. The command list opens them too.">{toggle("ribbonVisible")}</SettingRow>
            {platform.capabilities.wsl && (
              <SettingRow label="Linux folders (WSL)" description="Offer to open a folder inside Linux on this computer.">{toggle("wslEnabled")}</SettingRow>
            )}
          </>)}
          {tab === "Editor" && (<>
            <SettingRow label="Text size" description="For your notes only.">
              {(control) => <Select {...control} value={settings.fontSize} onChange={(e) => set("fontSize", Number(e.target.value))}>
                {[13, 14, 15, 16, 17, 18, 20].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>}
            </SettingRow>
            <SettingRow label="Line width" description={settings.fullWidth ? "Not used while Full width is on." : "How wide a line gets before it wraps."}>
              {(control) => <Select {...control} disabled={settings.fullWidth} value={settings.readableWidth} onChange={(e) => set("readableWidth", Number(e.target.value))}>
                {[640, 720, 760, 820, 900].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>}
            </SettingRow>
            <SettingRow label="Full width" description="Use all the space. Useful for wide tables and code.">{toggle("fullWidth")}</SettingRow>
            <SettingRow label="Wrap long lines" description="Off lets a long line run past the edge.">{toggle("wordWrap")}</SettingRow>
            <SettingRow label="Line numbers" description="Show a number beside each line.">{toggle("lineNumbers")}</SettingRow>
            <SettingRow label="Show formatting as you type" description="Off shows every note as plain text.">{toggle("livePreview")}</SettingRow>
          </>)}
          {tab === "Appearance" && (<>
            <SettingRow label="Theme" description="Follow the system, or always use one.">
              <Segment label="Theme" value={settings.theme} onChange={(v) => set("theme", v)}
                options={[{ id: "system", label: "System" }, { id: "light", label: "Light" }, { id: "dark", label: "Dark" }]} />
            </SettingRow>
            <SettingRow label="Accent" description="Used for links, focus and selection.">
              <Segment label="Accent" value={settings.accent} onChange={(v) => set("accent", v)}
                options={[{ id: "violet", label: "Violet" }, { id: "blue", label: "Blue" }, { id: "graphite", label: "Graphite" }]} />
            </SettingRow>
            <SettingRow label="Writing font" description="For your notes only.">
              {(control) => <Select {...control} value={settings.editorFont} onChange={(e) => set("editorFont", e.target.value as Settings["editorFont"])}>
                <option value="system">Plain</option><option value="serif">Serif</option><option value="mono">Fixed width</option>
              </Select>}
            </SettingRow>
            <SettingRow label="Zoom" description="Makes everything larger or smaller, from 80% to 200%.">
              <span className="zoom-control" role="group" aria-label="Zoom">
                <IconButton label="Zoom out" disabled={settings.zoomLevel <= 0.8} onClick={() => zoom(-0.1)}>−</IconButton>
                <span className="zoom-value" aria-live="polite">{Math.round(settings.zoomLevel * 100)}%</span>
                <IconButton label="Zoom in" disabled={settings.zoomLevel >= 2} onClick={() => zoom(0.1)}><Icon name="plus" /></IconButton>
                <Button aria-label="Reset zoom to 100%" disabled={settings.zoomLevel === 1} onClick={() => set("zoomLevel", 1)}>Reset</Button>
              </span>
            </SettingRow>
            <SettingRow label="Title above the note" description="Off hides it. The name still shows in the tab.">{toggle("inlineTitle")}</SettingRow>
            <SettingRow label="Window frame" description="Takes effect after a restart.">
              {(control) => <Select {...control} value={settings.frameStyle} onChange={(e) => set("frameStyle", e.target.value as Settings["frameStyle"])}>
                <option value="auto">takenotes</option><option value="native">System</option>
              </Select>}
            </SettingRow>
          </>)}
          {tab === "Hotkeys" && <ShortcutSettings platform={platform} hotkeys={hotkeys} />}
          {tab === "Files & links" && (<>
            <SettingRow label="Save after I stop typing" description="How long a note waits before it saves by itself.">
              {(control) => <Select {...control} value={String(settings.autosaveMs)} onChange={(e) => set("autosaveMs", Number(e.target.value) as Settings["autosaveMs"])}>
                <option value="600">Quickly (0.6 s)</option><option value="1200">Normal (1.2 s)</option><option value="3000">Relaxed (3 s)</option><option value="10000">Slow (10 s)</option>
              </Select>}
            </SettingRow>
            <SettingRow label="Double-bracket links" description="Write links as [[Note name]]. Off writes ordinary links. Both always open.">{toggle("useWikilinks")}</SettingRow>
            <SettingRow label="Link style" description="How a new link names the note it goes to.">
              {(control) => <Select {...control} value={settings.linkFormat} onChange={(e) => set("linkFormat", e.target.value as Settings["linkFormat"])}>
                <option value="shortest">Just the name</option><option value="relative">Path from this note</option><option value="absolute">Path from the top folder</option>
              </Select>}
            </SettingRow>
            <SettingRow label="Update links on rename" description="Change links in other notes when a note is renamed or moved. Off asks each time.">{toggle("autoUpdateLinks")}</SettingRow>
            <SettingRow label="Where files go" description="For pictures and files you paste or drop into a note.">
              {(control) => <Select {...control} value={settings.attachmentLocation} onChange={(e) => set("attachmentLocation", e.target.value as Settings["attachmentLocation"])}>
                <option value="subfolder">A folder beside the note</option><option value="same-folder">Beside the note</option><option value="folder">One folder for all</option><option value="root">The top folder</option>
              </Select>}
            </SettingRow>
            {folderUsed && (
              <SettingRow label="Folder for files" description="The name of that folder.">
                {(control) => <Input {...control} type="text" value={settings.attachmentFolder} placeholder="attachments" onChange={(e) => set("attachmentFolder", e.target.value)} />}
              </SettingRow>
            )}
            <SettingRow label="Other kinds of file" description="When you drop a file takenotes can’t show.">
              {(control) => <Select {...control} value={settings.attachmentUnsupported} onChange={(e) => set("attachmentUnsupported", e.target.value as Settings["attachmentUnsupported"])}>
                <option value="link">Keep it and link to it</option><option value="skip">Leave it out</option>
              </Select>}
            </SettingRow>
            <SettingRow label="Folders search skips" description=".git, node_modules, dist, build and coverage are never searched." />
          </>)}
          {tab === "Daily notes & templates" && (<>
            <SettingRow label="Template folder" description="A folder in this workspace. A template can use {{title}}, {{date}} and {{time}}.">
              {(control) => <Input {...control} type="text" value={settings.templateFolder} placeholder="Templates" onChange={(e) => set("templateFolder", e.target.value)} />}
            </SettingRow>
            <SettingRow label="New tasks go to" description="Where New task adds a task.">
              {(control) => <Select {...control} value={settings.taskCaptureTarget} onChange={(e) => set("taskCaptureTarget", e.target.value as Settings["taskCaptureTarget"])}>
                <option value="daily">Today’s note</option><option value="inbox">Inbox</option>
              </Select>}
            </SettingRow>
          </>)}
          {tab === "Agents (MCP)" && <AgentSettings mcp={mcp} onCopy={onCopy} />}
          {tab === "Updates" && (<>
            <SettingRow label="Version" description={`takenotes ${version}`} />
            {!platform.capabilities.updates
              ? <SettingRow label="Updates" description="takenotes can update itself on Windows only, for now." />
              : updateReady
                ? <SettingRow label={`Version ${updateReady} is ready`} description="You can keep working while it downloads."><Button variant="primary" onClick={onCheckUpdates}>See the update</Button></SettingRow>
                : <SettingRow label="Check for updates" description="Finished releases only. Each download is checked before it runs."><Button onClick={onCheckUpdates}>Check for updates</Button></SettingRow>}
          </>)}
          {tab === "About" && (<>
            <div className="about-brand">
              <img src={lockupDarkUrl} className="only-dark" alt="takenotes" draggable={false} />
              <img src={lockupLightUrl} className="only-light" alt="takenotes" draggable={false} />
            </div>
            <SettingRow label="Version" description={version} />
            <SettingRow label="Your files" description="They stay where you put them, as plain text." />
            <SettingRow label="Your settings" description="They are kept on this computer only." />
          </>)}
        </div>
      </div>
    </div>
  );
}
