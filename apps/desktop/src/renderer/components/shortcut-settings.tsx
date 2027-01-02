import { useEffect, useMemo, useState, type JSX } from "react";
import { shortcutProblem } from "@takenotes/platform";
import { Button, IconButton, useAsk } from "@takenotes/ui/dom";
import { COMMAND_DEFINITIONS, type CommandDefinition, type CommandId } from "@takenotes/core/commands/registry";
import { COMMAND_GROUPS, commandGroup } from "@takenotes/core/commands/palette";
import { acceleratorFromKeyboardEvent, type HotkeysApi } from "../hooks/use-hotkeys";
import type { PlatformState } from "../hooks/use-platform";
import { Icon } from "./icons";

const TITLES = new Map<string, string>(COMMAND_DEFINITIONS.map((c) => [c.id, c.title.replace(/…$/, "")]));
const TAB = /^view\.tab\d$/;

/** Commands the system itself owns, or that repeat another one. */
function changeable(def: CommandDefinition, platform: PlatformState): boolean {
  if (["app.quit", "app.toggleFullscreen", "workspace.switch", "note.open"].includes(def.id)) return false;
  if (def.id === "workspace.openWsl") return platform.capabilities.wsl;
  if (def.id === "app.checkForUpdates") return platform.capabilities.updates;
  return true;
}

/** Every command with its keys. "Change" waits for the new ones. */
export function ShortcutSettings({ platform, hotkeys }: { platform: PlatformState; hotkeys: HotkeysApi }): JSX.Element {
  const ask = useAsk();
  const [waiting, setWaiting] = useState<CommandId | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const groups = useMemo(() => {
    const all = COMMAND_DEFINITIONS.filter((c) => changeable(c, platform));
    return [
      ...COMMAND_GROUPS.map((name) => ({ name: name as string, items: all.filter((c) => !TAB.test(c.id) && commandGroup(c) === name) })),
      { name: "Go to a tab", items: all.filter((c) => TAB.test(c.id)) },
    ].filter((g) => g.items.length > 0);
  }, [platform]);
  const clashOf = (id: CommandId): string => {
    const others = hotkeys.collisions.filter((c) => c.commands.includes(id)).flatMap((c) => c.commands).filter((c) => c !== id);
    return [...new Set(others)].map((c) => TITLES.get(c) ?? c).join(", ");
  };
  const stop = (): void => { setWaiting(null); setProblem(null); };
  const backTo = (id: CommandId): void => {
    stop();
    window.setTimeout(() => document.getElementById(`change-${id}`)?.focus());
  };

  return (<>
    <div className="settings-lead">
      <p>Choose Change, then press the new keys.</p>
      <Button disabled={Object.keys(hotkeys.overrides).length === 0} onClick={() => void ask({
        title: "Put every shortcut back?", confirm: "Reset shortcuts",
        body: "The shortcuts you changed or removed go back to how they came.",
      }).then((yes) => { if (yes) { stop(); hotkeys.resetAll(); } })}>Reset to defaults</Button>
    </div>
    {groups.map((group) => (
      <section key={group.name} aria-label={group.name}>
        <h2 className="settings-h">{group.name}</h2>
        <ul className="shortcut-list">
          {group.items.map(({ id }) => {
            const title = TITLES.get(id) ?? id;
            const keys = hotkeys.labelFor(id);
            const clash = clashOf(id);
            return (
              <li key={id}>
                <span className="shortcut-name">{title}
                  {waiting === id && problem ? <small role="alert">{problem}</small>
                    : clash && <small>Also used by {clash}. Only one of them works.</small>}
                </span>
                {waiting === id
                  ? <KeysButton title={title} onCancel={() => backTo(id)} onLeave={stop} onKeys={(keysPressed) => {
                      const why = shortcutProblem(keysPressed, id);
                      if (why) { setProblem(why); return; }
                      hotkeys.assign(id, keysPressed);
                      backTo(id);
                    }} />
                  : <>
                      {keys && <kbd className="k">{keys}</kbd>}
                      <Button id={`change-${id}`} size="sm" aria-label={`${keys ? "Change" : "Add"} the shortcut for ${title}`}
                        onClick={() => { setProblem(null); setWaiting(id); }}>{keys ? "Change" : "Add"}</Button>
                      {keys && <IconButton label={`Remove the shortcut for ${title}`} title="Remove"
                        onClick={() => { hotkeys.clear(id); backTo(id); }}><Icon name="x" /></IconButton>}
                    </>}
              </li>
            );
          })}
        </ul>
      </section>
    ))}
  </>);
}

/** Waits for keys. Everything pressed goes to it until Esc or a click elsewhere. */
function KeysButton({ title, onKeys, onCancel, onLeave }: { title: string; onKeys: (accelerator: string) => void; onCancel: () => void; onLeave: () => void }): JSX.Element {
  useEffect(() => { document.getElementById("shortcut-keys")?.focus(); }, []);
  return (
    <Button id="shortcut-keys" size="sm" className="shortcut-keys" aria-label={`Press the keys for ${title}. Escape cancels.`} onBlur={onLeave}
      onClick={onCancel}
      onKeyDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") { onCancel(); return; }
        const keys = acceleratorFromKeyboardEvent(e.nativeEvent);
        if (keys) onKeys(keys);
      }}
    >Press the keys. Esc cancels</Button>
  );
}
