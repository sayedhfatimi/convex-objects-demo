// Applies the reader's theme before the page first paints, so a stored "dark"
// never flashes light. Same rule as src/theme.ts (resolveTheme); keep in step.
// An external file, because the Content-Security-Policy allows no inline script.
(() => {
  let choice = "system";
  try {
    const stored = window.localStorage.getItem("convex-objects-demo.theme");
    if (stored === "light" || stored === "dark") choice = stored;
  } catch {
    // Blocked storage: follow the system.
  }
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = choice === "system" ? (systemDark ? "dark" : "light") : choice;
  document.documentElement.dataset.theme = theme;
})();
