import type { EmbedRef, FoundPicture, PictureFile } from "@takenotes/core/attachments/pictures";
import { getBridge } from "../bridge";

export type PictureProblem = "web" | "missing" | "several" | "large" | "linux" | "unreadable";

/** Shown in the picture's place. The link in the note stays as it is. */
export const PICTURE_PROBLEMS: Record<PictureProblem, (name: string) => string> = {
  web: (name) => `“${name}” is on the web. takenotes only shows pictures from your workspace.`,
  missing: (name) => `“${name}” isn’t in this workspace.`,
  several: (name) => `More than one file is called “${name}”. Add its folder to the link.`,
  large: (name) => `“${name}” is too large to show. The limit is 50 MB.`,
  linux: (name) => `“${name}” is in a Linux folder. Pictures there can’t be shown yet.`,
  unreadable: (name) => `“${name}” can’t be opened. The file may be damaged or locked.`,
};

/** What an editor needs to show the pictures its note links to. */
export type Pictures = {
  /** Null while the list of files isn't there yet. */
  find: (ref: EmbedRef) => FoundPicture | null;
  load: (file: PictureFile) => Promise<Blob | PictureProblem>;
};

export async function loadPicture(workspaceId: string, file: PictureFile): Promise<Blob | PictureProblem> {
  try {
    const read = await getBridge()?.file.readPicture(workspaceId, file.relativePath);
    if (read?.ok) return new Blob([new Uint8Array(read.result.bytes)], { type: read.result.type });
    switch (read?.error.code) {
      case "TOO_LARGE": return "large";
      case "NOT_FOUND": return "missing";
      case "INVALID_REQUEST": return "linux";
      default: return "unreadable";
    }
  } catch {
    return "unreadable";
  }
}
