import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { SidebarView } from "../components/chrome";
import type { PageView } from "../components/pages";
import { shellPanels, shellWidth, type ShellWidth, type SlidingPanel } from "../shell-layout";

/** Remembered panel visibility; anything unreadable falls back to the default. */
function readFlag(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "true";
  } catch { return fallback; }
}

type OpenState = boolean | ((open: boolean) => boolean);

export type ShellApi = {
  width: ShellWidth;
  view: SidebarView;
  page: PageView | null;
  settingsOpen: boolean;
  focusMode: boolean;
  sidebarOpen: boolean;
  /** The side panel is wanted. It shows only while a note is open. */
  panelOpen: boolean;
  /** The panel that slides over the note right now, if any. */
  sliding: SlidingPanel;
  /** Shows a sidebar view, leaving any page or Settings. */
  showView: (v: SidebarView) => void;
  showPage: (p: PageView) => void;
  showSettings: () => void;
  /** Leaves a page or Settings, back to the note. */
  showNote: () => void;
  closeSettings: () => void;
  setSidebarOpen: (open: OpenState) => void;
  setPanelOpen: (open: OpenState) => void;
  setFocusMode: (on: OpenState) => void;
  /** Closes the sliding panel. Focus goes back to whatever opened it, or to the note. */
  closeSliding: (focus?: "opener" | "note") => void;
};

/** Where the person is (view, page, Settings, focus mode) and which panels
 * show at the current width. Nothing here touches notes or files. */
export function useShell(zoom: number): ShellApi {
  const [view, setView] = useState<SidebarView>("files");
  const [page, setPage] = useState<PageView | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [dockedSidebar, setDockedSidebar] = useState(() => readFlag("takenotes.sidebarOpen", true));
  const [dockedPanel, setDockedPanel] = useState(() => readFlag("takenotes.rightOpen", true));
  const [sliding, setSliding] = useState<SlidingPanel>(null);
  const [width, setWidth] = useState<ShellWidth>(() => shellWidth(window.innerWidth, zoom));
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const read = (): void => setWidth(shellWidth(window.innerWidth, zoom));
    // At once, before the window is drawn at its new size. A frame later the note
    // would be measured squeezed between both sidebars, and a long note would
    // keep that wrong height.
    const measure = (): void => flushSync(read);
    read();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [zoom]);
  // A new width starts with nothing over the note.
  useEffect(() => { setSliding(null); }, [width]);
  useEffect(() => {
    try {
      localStorage.setItem("takenotes.sidebarOpen", String(dockedSidebar));
      localStorage.setItem("takenotes.rightOpen", String(dockedPanel));
    } catch { /* layout memory is a convenience */ }
  }, [dockedSidebar, dockedPanel]);

  const slide = useCallback((which: "sidebar" | "panel", open: OpenState) => {
    if (document.activeElement instanceof HTMLElement && !document.activeElement.closest(".is-sliding")) opener.current = document.activeElement;
    setSliding((cur) => {
      const next = typeof open === "function" ? open(cur === which) : open;
      return next ? which : cur === which ? null : cur;
    });
  }, []);
  // Focus mode hides both panels. Asking for one there means wanting to see
  // it, so it opens and focus mode ends; it never changes out of sight.
  const setSidebarOpen = useCallback((request: OpenState) => {
    const open = focusMode && request !== false ? true : request;
    if (open !== false) setFocusMode(false);
    if (width === "narrow") slide("sidebar", open); else setDockedSidebar(open);
  }, [width, slide, focusMode]);
  const setPanelOpen = useCallback((request: OpenState) => {
    const open = focusMode && request !== false ? true : request;
    if (open !== false) setFocusMode(false);
    if (width === "wide") setDockedPanel(open); else slide("panel", open);
  }, [width, slide, focusMode]);

  const focusNext = useRef<"opener" | "note" | null>(null);
  const closeSliding = useCallback((focus: "opener" | "note" = "opener") => {
    focusNext.current = focus;
    setSliding(null);
  }, []);
  // Opening moves focus into the panel, or the next key would go to the note
  // it covers. From the rail focus stays put: the sidebar is the next Tab stop.
  useLayoutEffect(() => {
    if (sliding !== null) {
      if (sliding === "sidebar" && document.activeElement?.closest(".ui-rail")) return;
      const first = sliding === "panel" ? "button" : ".search-input, [role=treeitem][tabindex='0']";
      const panel = document.querySelector<HTMLElement>(".is-sliding");
      (panel?.querySelector<HTMLElement>(first) ?? panel?.querySelector<HTMLElement>("button"))?.focus();
      return;
    }
    const to = focusNext.current;
    focusNext.current = null;
    // Only when the panel took focus away with it.
    if (document.activeElement && document.activeElement !== document.body) return;
    if (to === "note" || !opener.current?.isConnected) document.getElementById("main-content")?.focus({ preventScroll: true });
    else opener.current.focus({ preventScroll: true });
  }, [sliding]);
  // Tabbing out of a sliding panel into the note behind it closes the panel,
  // so focus is never on something that is covered.
  useEffect(() => {
    if (sliding === null) return;
    const onFocus = (e: FocusEvent): void => {
      if ((e.target as HTMLElement | null)?.closest?.("#main-content")) setSliding(null);
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [sliding]);

  const showNote = useCallback(() => { setPage(null); setSettingsOpen(false); }, []);
  const showView = useCallback((v: SidebarView) => { showNote(); setView(v); }, [showNote]);
  const showPage = useCallback((p: PageView) => { setSettingsOpen(false); setFocusMode(false); setSliding(null); setPage(p); }, []);
  const showSettings = useCallback(() => { setFocusMode(false); setSliding(null); setSettingsOpen(true); }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  const shown = shellPanels(width, { sidebar: dockedSidebar, panel: dockedPanel }, sliding);
  return {
    width, view, page, settingsOpen, focusMode, sidebarOpen: shown.sidebar, panelOpen: shown.panel, sliding,
    showView, showPage, showSettings, showNote, closeSettings, setSidebarOpen, setPanelOpen, setFocusMode, closeSliding,
  };
}
