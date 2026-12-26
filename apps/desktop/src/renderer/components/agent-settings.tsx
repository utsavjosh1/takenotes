import { useCallback, useEffect, useState, type JSX } from "react";
import { Button, Input, Select } from "@takenotes/ui/dom";
import type { McpClientsSummary, TakeNotesApi } from "../../preload/index";

/** What each tool does, in the words of the app. */
const DID: Record<string, string> = {
  workspace_list: "Listed workspaces", workspace_get: "Looked at a workspace",
  note_list: "Listed notes", note_read: "Read a note", note_create: "Created a note", note_update: "Changed a note", note_delete: "Deleted a note",
  "mcp:grant": "You approved it",
  search_notes: "Searched notes", daily_read: "Read today’s note", daily_append: "Added to today’s note",
};

/** Agents and the workspaces they may use (ADR-0012). Each one is approved for
 * one workspace at a time and can be stopped here. */
export function AgentSettings({ mcp, onCopy }: { mcp: TakeNotesApi["mcp"] | undefined; onCopy: (text: string) => void }): JSX.Element {
  const [summary, setSummary] = useState<McpClientsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const refresh = useCallback((): void => {
    if (!mcp) return;
    void mcp.clients().then((res) => {
      if (res.ok) { setSummary(res.result); setError(null); } else setError(res.error.message);
    });
  }, [mcp]);
  useEffect(refresh, [refresh]);
  if (!mcp) return <p className="muted">Agents need the takenotes app on a computer.</p>;
  const act = (promise: Promise<{ ok: boolean; error?: { message: string } }>): void => {
    void promise.then((res) => { refresh(); if (!res.ok) setError(res.error?.message ?? "That didn’t work. Try again."); });
  };
  const loading = <p className="muted" role="status">Loading…</p>;
  return (<>
    <p className="settings-lead">An agent can use a workspace only after you approve it. The app must be open.</p>
    {error && <p className="inline-error" role="alert">{error}</p>}
    <h2 className="settings-h">Waiting for you</h2>
    {!summary ? !error && loading
      : summary.pending.length === 0 ? <p className="muted">Nothing is waiting. An agent shows up here after it first asks.</p>
        : summary.pending.map((id) => {
          const workspaceId = picked[id] ?? summary.workspaces[0]?.id;
          return (
            <div className="agent-row" key={id}>
              <b>{id}</b>
              {workspaceId ? <>
                <span className="muted">can use</span>
                <Select aria-label={`Workspace for ${id}`} value={workspaceId} onChange={(e) => setPicked((p) => ({ ...p, [id]: e.target.value }))}>
                  {summary.workspaces.map((w) => <option key={w.id} value={w.id}>{w.displayName}</option>)}
                </Select>
                <Button variant="primary" onClick={() => act(mcp.grant(id, workspaceId))}>Approve</Button>
              </> : <span className="muted">Open a workspace first</span>}
            </div>
          );
        })}
    <h2 className="settings-h">Approved</h2>
    {!summary ? !error && loading
      : summary.granted.length === 0 ? <p className="muted">No agent can use your notes.</p>
        : summary.granted.map((client) => (
          <div className="agent-block" key={client.clientId}>
            {client.grants.map((grant) => (
              <div className="agent-row" key={grant.workspaceId}>
                <span className="agent-what"><b>{client.clientId}</b>
                  <small>{grant.displayName ?? "A workspace that is closed now"}, since {new Date(grant.grantedAt).toLocaleDateString()}</small></span>
                <Button aria-label={`Stop ${client.clientId} from using ${grant.displayName ?? "the closed workspace"}`}
                  onClick={() => act(mcp.revoke(client.clientId, grant.workspaceId))}>Revoke</Button>
              </div>
            ))}
            {client.grants.length > 1 && <div className="agent-all"><Button variant="ghost" onClick={() => act(mcp.revoke(client.clientId))}>Revoke all for {client.clientId}</Button></div>}
          </div>
        ))}
    <h2 className="settings-h">Recent activity</h2>
    {!summary ? !error && loading
      : summary.activity.length === 0 ? <p className="muted">Nothing yet.</p>
        : <table className="kbd-table">
          <thead><tr><th scope="col">Agent</th><th scope="col">What it did</th><th scope="col">When</th><th scope="col">Result</th></tr></thead>
          <tbody>
            {summary.activity.slice(0, 10).map((entry) => (
              <tr key={entry.seq}>
                <td>{entry.clientId}</td>
                <td>{DID[entry.tool] ?? entry.tool}</td>
                <td>{new Date(entry.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</td>
                <td>{entry.ok ? "Done" : entry.errorCode === "PERMISSION_DENIED" ? "Not allowed" : "Didn’t work"}</td>
              </tr>
            ))}
          </tbody>
        </table>}
    <h2 className="settings-h">Connect an agent</h2>
    <p className="muted">Give your agent this command to run.</p>
    <div className="agent-command">
      <Input aria-label="Command for your agent" type="text" readOnly value={summary?.sidecarCommand ?? ""} onFocus={(e) => e.target.select()} />
      <Button disabled={!summary} onClick={() => summary && onCopy(summary.sidecarCommand)}>Copy</Button>
    </div>
  </>);
}
