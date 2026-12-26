import type { TakeNotesApi } from "../preload/index";

type NoteText = { content: string; newlineStyle: "lf" | "crlf"; hadBom: boolean };

/** Makes a note with its text in one step, so a full disk can never leave an
 * empty file behind. Line endings other than the default are applied after. */
export async function createNoteWith(bridge: TakeNotesApi, workspaceId: string, relativePath: string, note: NoteText): ReturnType<TakeNotesApi["file"]["create"]> {
  const created = await bridge.file.create(workspaceId, relativePath, note.content);
  if (!created.ok || (note.newlineStyle === "lf" && !note.hadBom)) return created;
  const styled = await bridge.file.write({ workspaceId, relativePath, content: note.content, expectedHash: created.result.hash, newlineStyle: note.newlineStyle, hadBom: note.hadBom });
  // The text is already in the file; only the line endings differ.
  return styled.ok ? styled : created;
}
