import { shellWidths } from "@takenotes/ui";

/** How much room the window has:
 * - `wide`: sidebar, note and side panel sit side by side.
 * - `medium`: the side panel slides over the note.
 * - `narrow`: the sidebar slides over too, from the rail. */
export type ShellWidth = "wide" | "medium" | "narrow";

/** `innerWidth` does not know about the zoom inside the app, so it is divided
 * by it: a 1280px window at 200% has the room of a 640px one. */
export function shellWidth(innerWidth: number, zoom: number): ShellWidth {
  const px = innerWidth / (zoom > 0 ? zoom : 1);
  if (px >= shellWidths.wide) return "wide";
  return px >= shellWidths.medium ? "medium" : "narrow";
}

/** The one panel that is sliding over the note. */
export type SlidingPanel = "sidebar" | "panel" | null;

/** Which panels show. A sliding panel starts closed and never changes what is
 * remembered for wider windows. */
export function shellPanels(width: ShellWidth, docked: { sidebar: boolean; panel: boolean }, sliding: SlidingPanel): { sidebar: boolean; panel: boolean } {
  return {
    sidebar: width === "narrow" ? sliding === "sidebar" : docked.sidebar,
    panel: width === "wide" ? docked.panel : sliding === "panel",
  };
}

/** Space kept for the window buttons, on the side the system draws them. A
 * window with the system's own frame needs none. */
export function captionSide(platform: "windows" | "macos" | "linux", frameStyle: string): "start" | "end" | "none" {
  if (frameStyle === "native" || platform === "linux") return "none";
  return platform === "macos" ? "start" : "end";
}
