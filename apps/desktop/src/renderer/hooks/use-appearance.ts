import { useEffect } from "react";
import { resolveTheme } from "@takenotes/ui";
import { appearanceVars, clampZoom, stepZoom, type AppearanceTheme } from "@takenotes/core/appearance/appearance";
import { getBridge } from "../bridge";
import { fileName, type Settings } from "../components/types";
import { useSettingsStore } from "../stores/settings";

export function useAppearance({ settings, setSettings, sidebarWidth, activeTabPath, workspaceName }: {
  settings: Settings;
  setSettings: (s: Settings) => void;
  sidebarWidth: number;
  activeTabPath: string | undefined;
  workspaceName: string | undefined;
}): void {
  // Step 9 appearance application: one effect owns every DOM write from
  // settings (theme + accent + editor face + zoom + window title), so a
  // switch never remounts editors or disturbs cursor/scroll/undo —
  // CodeMirror reads the same `--accent` / `--font-editor` variables.
  useEffect(() => {
    localStorage.setItem("takenotes.settings", JSON.stringify(settings));
    const theme: AppearanceTheme = resolveTheme(settings.theme, window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.accent = settings.accent;
    const root = document.documentElement.style;
    const vars = appearanceVars({
      editorFont: settings.editorFont,
      fontSize: settings.fontSize,
      lineHeight: settings.lineHeight,
      readableWidth: settings.readableWidth,
    });
    for (const [key, value] of Object.entries(vars)) root.setProperty(key, value);
    // Whole-app zoom via CSS (persisted in settings, works offline and in
    // browser mode). Native menu zoom roles compound on top of this — a
    // known wart unified in slice 6c (single zoom path).
    root.setProperty("zoom", String(clampZoom(settings.zoomLevel)));
    // For the few sizes set by the system, which do not grow with the zoom.
    root.setProperty("--app-zoom", String(clampZoom(settings.zoomLevel)));
    // Tab title bar: the OS window/taskbar names the active note, falling
    // back to the workspace and then the app name. Never a file path.
    document.title = activeTabPath
      ? `takenotes — ${fileName(activeTabPath)}`
      : workspaceName ? `takenotes — ${workspaceName}` : "takenotes";
    localStorage.setItem("takenotes.sidebarWidth", String(sidebarWidth));
  }, [settings, sidebarWidth, activeTabPath, workspaceName]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (): void => {
      if (settings.theme !== "system") return;
      // System flip only re-resolves the theme attribute — accent pairs
      // are theme-keyed in CSS (`[data-theme="dark"][data-accent]`).
      document.documentElement.dataset.theme = mq.matches ? "dark" : "light";
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings]);

  // Zoom quick-adjust (`app.zoomIn/Out/Reset` from palette or keyboard):
  // single path into settings so the factor persists and the effect above
  // applies it. Reads fresh state so stale closures never lose a step.
  useEffect(() => {
    const adjust = (direction: "in" | "out" | "reset"): void => {
      const current = useSettingsStore.getState().settings;
      const zoomLevel = direction === "reset" ? 1 : stepZoom(current.zoomLevel, direction);
      if (zoomLevel !== current.zoomLevel) setSettings({ ...current, zoomLevel });
    };
    const onIn = (): void => adjust("in");
    const onOut = (): void => adjust("out");
    const onReset = (): void => adjust("reset");
    window.addEventListener("takenotes:zoom-in", onIn);
    window.addEventListener("takenotes:zoom-out", onOut);
    window.addEventListener("takenotes:zoom-reset", onReset);
    return () => {
      window.removeEventListener("takenotes:zoom-in", onIn);
      window.removeEventListener("takenotes:zoom-out", onOut);
      window.removeEventListener("takenotes:zoom-reset", onReset);
    };
  }, [setSettings]);

  // Step 9 frame preference: main reads the stored value before the
  // renderer exists, so mirror the setting into the profile file (the
  // sole writer). Idempotent — also heals a missing file on launch.
  // Silent on failure: the window still opens with the default frame.
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    void bridge.app.setFrameStyle(settings.frameStyle).catch(() => undefined);
  }, [settings.frameStyle]);
}
