import { useEffect, useState } from "react";
import {
  readChoice,
  resolveTheme,
  saveChoice,
  THEME_CHOICES,
  type ThemeChoice,
} from "./theme";

const LABELS: Record<ThemeChoice, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

const systemQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

/** Local storage, or nothing when the browser blocks it (the choice then lasts this view). */
function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** System, Light or Dark; sets `data-theme` on the page, as `theme-init.js` does at load. */
export function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>(() => {
    const s = storage();
    return s ? readChoice(s) : "system";
  });

  useEffect(() => {
    const query = systemQuery();
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(
        choice,
        query.matches,
      );
    };
    apply();
    // Only "system" follows the system setting as it changes.
    if (choice !== "system") return;
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [choice]);

  const choose = (next: ThemeChoice) => {
    setChoice(next);
    const s = storage();
    if (s) saveChoice(s, next);
  };

  return (
    <fieldset className="theme-toggle">
      <legend>Theme</legend>
      {THEME_CHOICES.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={choice === option}
          onClick={() => choose(option)}
        >
          {LABELS[option]}
        </button>
      ))}
    </fieldset>
  );
}
