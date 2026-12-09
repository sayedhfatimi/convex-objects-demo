import { describe, expect, test } from "vitest";
import {
  formatBytes,
  makePng,
  makeText,
  mislabelled,
  OVERSIZED_BYTES,
  oversized,
} from "./samples";

const at = new Date(2026, 11, 9, 14, 5, 9);

describe("samples", () => {
  test("makeText is a small text/plain file named for the time", async () => {
    const file = makeText(at);
    expect(file.type).toBe("text/plain");
    expect(file.name).toMatch(/^note-.*\.txt$/);
    expect(file.size).toBeGreaterThan(0);
    expect(file.size).toBeLessThan(1_000);
    expect(await file.text()).toContain("made in the browser");
  });

  test("oversized is 2 MB of text declared as a 1,000-byte text file", () => {
    const { file, declared } = oversized();
    expect(file.type).toBe("text/plain");
    expect(file.size).toBe(OVERSIZED_BYTES);
    expect(OVERSIZED_BYTES).toBeGreaterThan(1_000_000);
    expect(declared).toEqual({ contentType: "text/plain", size: 1_000 });
  });

  test("mislabelled is honest about its size and lies about its type", () => {
    const { file, declared } = mislabelled();
    expect(file.type).toBe("text/plain");
    expect(file.size).toBeLessThan(1_000);
    expect(declared).toEqual({ contentType: "image/png", size: file.size });
  });

  // The test runtime has no DOM canvas; the browser check covers the PNG.
  test.skipIf(typeof document === "undefined")(
    "makePng is a small image/png",
    async () => {
      const file = await makePng(at);
      expect(file.type).toBe("image/png");
      expect(file.size).toBeLessThan(1_000_000);
    },
  );

  test("formatBytes uses the component's decimal units", () => {
    expect(formatBytes(999)).toBe("999 bytes");
    expect(formatBytes(1_500)).toBe("1.5 KB");
    expect(formatBytes(3_000_000)).toBe("3.00 MB");
  });
});
