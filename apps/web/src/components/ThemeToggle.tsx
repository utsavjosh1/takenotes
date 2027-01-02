import { IconButton } from "@takenotes/ui/dom";
import { useEffect, useRef, useState } from "react";
import { applyTheme, parseTheme, readThemePreference, resolveTheme, THEME_STORAGE_KEY, type Theme } from "../theme";
import { Icon } from "./Icon";

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => parseTheme(document.documentElement.dataset.theme) ?? resolveTheme(readThemePreference(), window.matchMedia("(prefers-color-scheme: dark)").matches));
  const preference = useRef(readThemePreference());

  useEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const next = resolveTheme(preference.current, system.matches);
      applyTheme(next);
      setTheme(next);
    };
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
    setTheme(next);
  }

  return <IconButton className="theme-toggle" label={`Switch to ${theme === "light" ? "dark" : "light"} theme`} onClick={toggle}>
    <Icon name={theme === "light" ? "moon" : "sun"} />
  </IconButton>;
}
