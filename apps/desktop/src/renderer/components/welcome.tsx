import type { JSX, ReactNode } from "react";
import { Button, Chip } from "@takenotes/ui/dom";
import type { RecentWorkspaceInfo } from "@takenotes/contracts/ipc";
import { Icon } from "./icons";
import lockupDarkUrl from "../assets/brand/takenotes-lockup-dark.svg";
import lockupLightUrl from "../assets/brand/takenotes-lockup-light.svg";

export type RecentServer = { address: string; name: string };
const SERVERS_KEY = "takenotes.recentServers";

export function readRecentServers(): RecentServer[] {
  try { return JSON.parse(localStorage.getItem(SERVERS_KEY) ?? "[]") as RecentServer[]; } catch { return []; }
}
export function rememberServer(address: string): RecentServer[] {
  const next = [{ address, name: new URL(address).host }, ...readRecentServers().filter((s) => s.address !== address)].slice(0, 5);
  try { localStorage.setItem(SERVERS_KEY, JSON.stringify(next)); } catch { /* recents are a convenience */ }
  return next;
}

type RecentRow = { key: string; badge: string; name: string; path: string; open: () => void };

/** The first screen: open or create a workspace, or go back to one. */
export function WelcomeScreen({ recents, servers, opening, wslEnabled, onOpenFolder, onOpenWsl, onCreate, onSignIn, onOpenRecent, onOpenServer, children }: {
  recents: Array<RecentWorkspaceInfo | { name: string; kind: string }>;
  servers: RecentServer[];
  opening: boolean;
  wslEnabled: boolean;
  onOpenFolder: () => void; onOpenWsl: () => void; onCreate: () => void; onSignIn: () => void;
  onOpenRecent: (id: string | undefined) => void;
  onOpenServer: (address: string) => void;
  children?: ReactNode;
}): JSX.Element {
  const rows: RecentRow[] = [
    ...recents.map((r, i): RecentRow => {
      const name = "displayName" in r ? r.displayName : r.name;
      const id = "id" in r ? r.id : undefined;
      return { key: id ?? `${name}-${i}`, badge: "", name, path: "path" in r && r.path ? r.path : "", open: () => onOpenRecent(id) };
    }),
    ...servers.map((s): RecentRow => ({ key: s.address, badge: "Server", name: s.name, path: s.address, open: () => onOpenServer(s.address) })),
  ];
  // Nothing opened yet: say what a workspace is, and suggest making one.
  const first = rows.length === 0;
  const create = <Button key="create" size="lg" variant={first ? "primary" : "default"} disabled={opening} onClick={onCreate}><Icon name="plus" />Create a workspace</Button>;
  const open = <Button key="open" size="lg" variant={first ? "default" : "primary"} disabled={opening} onClick={onOpenFolder}><Icon name="folder" />{first ? "Open a folder I already have" : "Open a folder"}</Button>;
  return (
    <main className="welcome">
      <div className="welcome-in">
        <img src={lockupDarkUrl} className="brand-logo only-dark" alt="" draggable={false} />
        <img src={lockupLightUrl} className="brand-logo only-light" alt="" draggable={false} />
        <h1>Welcome to takenotes</h1>
        <p className="welcome-lead">Your notes stay plain text files you own.</p>
        <div className="welcome-actions">{first ? [create, open] : [open, create]}</div>
        {first && <p className="muted">A workspace is a folder on your computer. Each note is one file inside it, and you can open those files without takenotes too.</p>}
        {children}
        {opening && <p className="muted" role="status">Opening…</p>}
        {rows.length > 0 && (
          <section className="recent-list" aria-labelledby="recent-h">
            <h2 id="recent-h">Recent</h2>
            {rows.map((r) => (
              <button key={r.key} type="button" className="recent-item" onClick={r.open} disabled={opening} title={r.path || undefined}>
                <Icon name={r.badge ? "cloud" : "folder"} />
                <span className="recent-what">
                  <span className="n"><span>{r.name}</span>{r.badge && <Chip>{r.badge}</Chip>}</span>
                  {r.path && <span className="d">{r.path}</span>}
                </span>
              </button>
            ))}
          </section>
        )}
        <div className="welcome-more">
          {wslEnabled && <button type="button" className="linklike" onClick={onOpenWsl} disabled={opening}>Open a Linux (WSL) folder</button>}
          <button type="button" className="linklike" onClick={onSignIn} disabled={opening}>Sign in to a server</button>
        </div>
      </div>
    </main>
  );
}

export function NoNotesState({ onNew }: { onNew: () => void }): JSX.Element {
  return (
    <div className="pane-empty-note">
      <p><b>No notes yet</b></p>
      <p className="muted">Notes you add to this folder show up here.</p>
      <Button variant="primary" onClick={onNew}>New note</Button>
    </div>
  );
}
