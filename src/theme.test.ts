import { describe, expect, it } from "vitest";
import { readChoice, resolveTheme, saveChoice, THEME_KEY } from "./theme";

const memory = (initial: Record<string, string> = {}) => {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  };
};

describe("theme", () => {
  it("a stored light or dark choice is read back", () => {
    expect(readChoice(memory({ [THEME_KEY]: "dark" }))).toBe("dark");
    expect(readChoice(memory({ [THEME_KEY]: "light" }))).toBe("light");
  });

  it("nothing stored, or an unknown value, means system", () => {
    expect(readChoice(memory())).toBe("system");
    expect(readChoice(memory({ [THEME_KEY]: "sepia" }))).toBe("system");
  });

  it("storage that throws means system", () => {
    const blocked = {
      getItem: (): string | null => {
        throw new Error("blocked");
      },
    };
    expect(readChoice(blocked)).toBe("system");
  });

  it("saving system clears the stored choice", () => {
    const storage = memory({ [THEME_KEY]: "dark" });
    saveChoice(storage, "system");
    expect(storage.items.has(THEME_KEY)).toBe(false);
    saveChoice(storage, "light");
    expect(storage.items.get(THEME_KEY)).toBe("light");
  });

  it("saving to storage that throws does not throw", () => {
    const blocked = {
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {
        throw new Error("full");
      },
    };
    expect(() => saveChoice(blocked, "dark")).not.toThrow();
  });

  it("system follows the system setting; light and dark override it", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});
