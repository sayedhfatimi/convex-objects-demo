/**
 * The lines strictly between `// #region <region>` and the next
 * `// #endregion`, with their common leading indentation removed.
 */
export function excerpt(source: string, region: string): string {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex(
    (line) => line.trim() === `// #region ${region}`,
  );
  const end = lines.findIndex(
    (line, i) => i > start && line.trim() === "// #endregion",
  );
  if (start === -1 || end === -1) throw new Error(`region ${region} not found`);

  const body = lines.slice(start + 1, end);
  const indents = body
    .filter((line) => line.trim() !== "")
    .map((line) => line.length - line.trimStart().length);
  const cut = indents.length > 0 ? Math.min(...indents) : 0;
  return body.map((line) => line.slice(cut)).join("\n");
}
