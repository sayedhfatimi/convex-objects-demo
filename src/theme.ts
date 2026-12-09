/**
 * The page's theme: the reader's choice (system, light or dark), kept in this
 * browser's storage, resolved against the system setting into the
 * `data-theme` attribute the stylesheet reads. `public/theme-init.js` applies
 * the same rule before the page first paints; keep the two in step.
 */
export const THEME_KEY = "convex-objects-demo.theme";

export const THEME_CHOICES = ["system", "light", "dark"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type Theme = "light" | "dark";

const isChoice = (value: string | null): value is ThemeChoice =>
  value !== null && (THEME_CHOICES as readonly string[]).includes(value);

/** The stored choice, or `system` when nothing valid is stored. */
export function readChoice(storage: Pick<Storage, "getItem">): ThemeChoice {
  try {
    const stored = storage.getItem(THEME_KEY);
    return isChoice(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

/** Store the choice; `system` clears it. Blocked storage keeps it for this view only. */
export function saveChoice(
  storage: Pick<Storage, "setItem" | "removeItem">,
  choice: ThemeChoice,
): void {
  try {
    if (choice === "system") storage.removeItem(THEME_KEY);
    else storage.setItem(THEME_KEY, choice);
  } catch {
    // Blocked or full storage: the choice still applies to this page view.
  }
}

/** The theme to show for a choice, given whether the system prefers dark. */
export function resolveTheme(choice: ThemeChoice, systemDark: boolean): Theme {
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}
