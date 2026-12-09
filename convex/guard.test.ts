/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { owns } from "./guard";
import { objects } from "./objects";
import { setup, signUp } from "./test.setup";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("owns", () => {
  test("returns the object to its owner and refuses anyone else", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const { id } = await t.run((ctx) =>
      objects.createUpload(ctx, {
        store: "scratch",
        owner: a.id,
        contentType: "text/plain",
        size: 5,
      }),
    );
    const info = await t.run((ctx) => owns(ctx, a.id, id));
    expect(info).toMatchObject({ id, owner: a.id, status: "pending" });
    await expect(t.run((ctx) => owns(ctx, b.id, id))).rejects.toMatchObject({
      data: { code: "NOT_YOURS" },
    });
  });

  test("a malformed or unknown id is NOT_YOURS", async () => {
    const t = setup();
    const { id: person } = await signUp(t);
    for (const bad of ["", "nope", person as string]) {
      await expect(
        t.run((ctx) => owns(ctx, person, bad)),
      ).rejects.toMatchObject({ data: { code: "NOT_YOURS" } });
    }
  });
});
