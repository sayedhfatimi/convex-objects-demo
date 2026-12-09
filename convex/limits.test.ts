/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { rateLimiter } from "./limits";
import { objects } from "./objects";
import { type Demo, setup, signUp } from "./test.setup";

// Covered elsewhere, not repeated here: pending uploads count toward the
// quota (`files.test.ts` "mine lists …" for the usage line, `uploads.test.ts`
// "a sixth object is refused with QUOTA" with pending rows only); a refused
// start spends no `uploadsDaily` (`uploads.test.ts`: TYPE_REFUSED, QUOTA,
// a long content type, YOUR_DAILY_LIMIT and a `bytesDaily` debt); the writes
// bucket itself (`auth.test.ts` "throttle refuses …") and that every write
// takes a token (`files.test.ts` "writes").

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  // Noon UTC, so the next day's window is 12 hours off, well inside a
  // session's 24 hours.
  vi.useFakeTimers({ now: Math.floor(Date.now() / DAY) * DAY + DAY / 2 });
});
afterEach(() => {
  vi.useRealTimers();
});

const text = (size: number, store: "scratch" | "shelf" = "scratch") => ({
  store,
  contentType: "text/plain",
  size,
  name: "hello.txt",
  expiry: 10 as const,
});

type Limit = "uploadsDaily" | "uploadsPerPerson" | "bytesDaily";

const value = (t: Demo, name: Limit, key?: Id<"users">) =>
  t.run(
    async (ctx) =>
      (await rateLimiter.getValue(ctx, name, key ? { key } : {})).value,
  );

const spend = (t: Demo, name: Limit, count: number, key?: Id<"users">) =>
  t.run((ctx) =>
    rateLimiter.limit(ctx, name, { count, ...(key ? { key } : {}) }),
  );

/** The first millisecond of the next UTC day: a fixed window's edge. */
const nextUtcDay = () => Math.floor(Date.now() / DAY) * DAY + DAY;

describe("limits", () => {
  test("the writes limit refuses the 11th rapid write, and a token is back 3 seconds later", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const ids: string[] = [];
    // Ten writes in a row: five links in each store, inside both quotas.
    for (let i = 0; i < 10; i++) {
      const { id } = await as.mutation(
        api.uploads.start,
        text(5, i % 2 ? "shelf" : "scratch"),
      );
      ids.push(id);
    }
    const first = ids[0] as string;
    await expect(
      as.mutation(api.files.remove, { id: first }),
    ).rejects.toMatchObject({ data: { code: "TOO_FAST" } });
    const status = () =>
      t.run(async (ctx) => (await objects.get(ctx, first as never))?.status);
    expect(await status()).toBe("pending");
    // 20 a minute: one token every 3 seconds.
    vi.advanceTimersByTime(3000);
    await as.mutation(api.files.remove, { id: first });
    expect(await status()).toBe("deleting");
  });

  test("bytesDaily refuses a start the day's bytes can't hold, spending nothing, and reopens at 00:00 UTC", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    await spend(t, "bytesDaily", 500_000_000 - 100);
    // What is left still takes a link of exactly that size; a link only
    // checks, so it spends no bytes.
    await as.mutation(api.uploads.start, text(100));
    expect(await value(t, "bytesDaily")).toBe(100);
    const uploads = await value(t, "uploadsDaily");
    const mine = await value(t, "uploadsPerPerson", person);
    await expect(
      as.mutation(api.uploads.start, text(101)),
    ).rejects.toMatchObject({ data: { code: "DAILY_LIMIT" } });
    expect(await value(t, "uploadsDaily")).toBe(uploads);
    expect(await value(t, "uploadsPerPerson", person)).toBe(mine);
    expect(await value(t, "bytesDaily")).toBe(100);

    vi.setSystemTime(nextUtcDay() - 1);
    await expect(
      as.mutation(api.uploads.start, text(101)),
    ).rejects.toMatchObject({ data: { code: "DAILY_LIMIT" } });
    vi.setSystemTime(nextUtcDay());
    // A new window: the same declared size is taken.
    await as.mutation(api.uploads.start, text(101));
  });

  test("the day's 2,001st upload link is refused for everyone, spending none of the person's, and reopens at 00:00 UTC", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    await spend(t, "uploadsDaily", 2000);
    const mine = await value(t, "uploadsPerPerson", person);
    await expect(as.mutation(api.uploads.start, text(5))).rejects.toMatchObject(
      { data: { code: "DAILY_LIMIT" } },
    );
    await expect(as.action(api.files.note, { note: 0 })).rejects.toMatchObject({
      data: { code: "DAILY_LIMIT" },
    });
    expect(await value(t, "uploadsPerPerson", person)).toBe(mine);
    const other = await signUp(t);
    await expect(
      other.as.mutation(api.uploads.start, text(5)),
    ).rejects.toMatchObject({ data: { code: "DAILY_LIMIT" } });

    vi.setSystemTime(nextUtcDay());
    await as.mutation(api.uploads.start, text(5));
    expect(await value(t, "uploadsDaily")).toBe(1999);
  });

  test("a person's 40 upload links reopen at 00:00 UTC", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    await spend(t, "uploadsPerPerson", 40, person);
    await expect(as.mutation(api.uploads.start, text(5))).rejects.toMatchObject(
      { data: { code: "YOUR_DAILY_LIMIT" } },
    );
    vi.setSystemTime(nextUtcDay());
    await as.mutation(api.uploads.start, text(5));
    expect(await value(t, "uploadsPerPerson", person)).toBe(39);
  });
});
