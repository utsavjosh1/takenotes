import { IconButton } from "@takenotes/ui/dom";
import { useEffect, useRef } from "react";
import { applyTheme, parseTheme, readThemePreference, resolveTheme, THEME_STORAGE_KEY, useSiteTheme, type Theme } from "../theme";
import { Icon } from "./Icon";

export function ThemeToggle() {
  const theme = useSiteTheme() ?? "light";
  const preference = useRef<Theme | null>(null);

  useEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    preference.current = readThemePreference();
    const sync = () => applyTheme(resolveTheme(preference.current, system.matches));
    const onSystemChange = () => { if (preference.current === null) sync(); };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
      preference.current = parseTheme(event.newValue);
      sync();
    };
    sync();
    system.addEventListener("change", onSystemChange);
    window.addEventListener("storage", onStorage);
    return () => {
      system.removeEventListener("change", onSystemChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function toggle(): void {
    const next: Theme = theme === "light" ? "dark" : "light";
    preference.current = next;
    try { window.localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* In-memory preference still works. */ }
    applyTheme(next);
  }

  return <IconButton className="theme-toggle" label={`Switch to ${theme === "light" ? "dark" : "light"} theme`} onClick={toggle}>
    <Icon name={theme === "light" ? "moon" : "sun"} />
  </IconButton>;
}
