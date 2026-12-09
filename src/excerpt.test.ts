import { describe, expect, test } from "vitest";
import { excerpt } from "./excerpt";
import { REGIONS } from "./regions";

const sample = [
  "const before = 1;",
  "function f() {",
  "  // #region inner",
  "  const a = 1;",
  "  if (a) {",
  "    return a;",
  "  }",
  "  // #endregion",
  "}",
].join("\n");

describe("excerpt", () => {
  test("excerpt returns the dedented region", () => {
    expect(excerpt(sample, "inner")).toBe(
      ["const a = 1;", "if (a) {", "  return a;", "}"].join("\n"),
    );
  });

  test("a missing region throws", () => {
    expect(() => excerpt(sample, "nope")).toThrow(/region nope not found/);
  });

  test("every region the page shows exists in the real source", () => {
    expect(REGIONS.length).toBeGreaterThan(0);
    for (const { source, region } of REGIONS) {
      expect(excerpt(source, region).trim()).not.toBe("");
    }
    const stores = REGIONS.find((r) => r.region === "stores");
    expect(stores && excerpt(stores.source, stores.region)).toContain(
      'provider: "convex"',
    );
  });

  test("region names are unique", () => {
    const names = REGIONS.map((r) => r.region);
    expect(new Set(names).size).toBe(names.length);
  });
});
