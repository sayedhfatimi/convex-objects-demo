/// <reference types="vite/client" />
import type { ObjectId } from "@sayedhfatimi/convex-objects";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { YOUR_DAILY_MOVES } from "./errors";
import { rateLimiter } from "./limits";
import { objects } from "./objects";
import { type Demo, settle, setup, signUp, storeFile } from "./test.setup";

// The transfer itself fetches the source's serving URL, which convex-test
// can't serve: these tests start moves and never run the transfer pool.
// `scripts/smoke.ts` proves the move end to end on the local backend.

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

type Caller = Awaited<ReturnType<typeof signUp>>["as"];

const hello = {
  store: "scratch" as const,
  contentType: "text/plain",
  size: 5,
  name: "hello.txt",
  expiry: 10 as const,
};

async function upload(t: Demo, as: Caller) {
  const { id } = await as.mutation(api.uploads.start, hello);
  const storageId = await storeFile(t, "hello", "text/plain");
  await as.mutation(api.uploads.finish, { id, storageId });
  await settle(t);
  return id as ObjectId;
}

const moves = (t: Demo) => t.run((ctx) => ctx.db.query("moves").collect());

describe("files.move", () => {
  test("move starts a job and records it for the caller", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    const id = await upload(t, as);
    const jobId = await as.mutation(api.files.move, { id });
    expect(jobId).toBeTypeOf("string");
    expect(await moves(t)).toMatchObject([
      { owner: person, jobId, objectId: id },
    ]);
    const job = await as.query(api.files.job, { jobId });
    expect(job).toMatchObject({ id: jobId, kind: "move", status: "running" });
  });

  test("job refuses a job id the caller didn't start", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const id = await upload(t, a.as);
    const jobId = await a.as.mutation(api.files.move, { id });
    for (const bad of [jobId, "nope"]) {
      await expect(
        b.as.query(api.files.job, { jobId: bad }),
      ).rejects.toMatchObject({ data: { code: "NOT_YOURS" } });
    }
    await expect(t.query(api.files.job, { jobId })).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });

  test("move refuses another person's object and a pending one", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const ready = await upload(t, a.as);
    for (const bad of [ready, "nope"]) {
      await expect(
        b.as.mutation(api.files.move, { id: bad }),
      ).rejects.toMatchObject({ data: { code: "NOT_YOURS" } });
    }
    const { id: pending } = await a.as.mutation(api.uploads.start, hello);
    await expect(
      a.as.mutation(api.files.move, { id: pending }),
    ).rejects.toMatchObject({ data: { code: "NOT_READY" } });
    expect(await moves(t)).toEqual([]);
    const row = await t.run((ctx) => objects.get(ctx, ready));
    expect(row).toMatchObject({ store: "scratch", status: "ready" });
  });

  test("the 501st move of the day is refused", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const id = await upload(t, as);
    await t.run((ctx) => rateLimiter.limit(ctx, "movesDaily", { count: 500 }));
    await expect(as.mutation(api.files.move, { id })).rejects.toMatchObject({
      data: { code: "DAILY_LIMIT" },
    });
    expect(await moves(t)).toEqual([]);
  });

  test("the 21st move of a person's day is refused; someone else can still move", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const mine = await upload(t, a.as);
    const theirs = await upload(t, b.as);
    await t.run((ctx) =>
      rateLimiter.limit(ctx, "movesPerPerson", { key: a.id, count: 20 }),
    );
    const daily = () =>
      t.run(
        async (ctx) => (await rateLimiter.getValue(ctx, "movesDaily")).value,
      );
    const before = await daily();
    await expect(
      a.as.mutation(api.files.move, { id: mine }),
    ).rejects.toMatchObject({
      data: { code: "YOUR_DAILY_LIMIT", message: YOUR_DAILY_MOVES },
    });
    expect(await daily()).toBe(before);
    expect(await moves(t)).toEqual([]);
    await b.as.mutation(api.files.move, { id: theirs });
    expect(await moves(t)).toHaveLength(1);
  });

  test("a move spends one of the person's and one of the day's moves", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    const id = await upload(t, as);
    const left = () =>
      t.run(async (ctx) => [
        (await rateLimiter.getValue(ctx, "movesPerPerson", { key: person }))
          .value,
        (await rateLimiter.getValue(ctx, "movesDaily")).value,
      ]);
    const [mine = 0, daily = 0] = await left();
    await as.mutation(api.files.move, { id });
    expect(await left()).toEqual([mine - 1, daily - 1]);
  });
});
