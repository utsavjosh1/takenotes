import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
export const THEME_STORAGE_KEY = "takenotes.web.theme";

export function parseTheme(value: string | null | undefined): Theme | null {
  return value === "light" || value === "dark" ? value : null;
}

export function readThemePreference(): Theme | null {
  try {
    return parseTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    // Sandboxed/private browsing may deny storage. The toggle still works.
    return null;
  }
}

export function resolveTheme(preference: Theme | null, prefersDark: boolean): Theme {
  return preference ?? (prefersDark ? "dark" : "light");
}

function subscribeTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** The theme on screen, or null in the built HTML, where it isn't known yet. */
export function useSiteTheme(): Theme | null {
  return useSyncExternalStore(subscribeTheme, () => parseTheme(document.documentElement.dataset.theme), () => null);
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  // The browser chrome follows the page colour; read it from the token, not a copy.
  const page = getComputedStyle(document.documentElement).getPropertyValue("--editor").trim();
  if (page) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", page);
}
