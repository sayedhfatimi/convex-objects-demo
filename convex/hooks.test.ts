/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { objects } from "./objects";
import {
  type Demo,
  drain,
  settle,
  setup,
  signUp,
  storeFile,
} from "./test.setup";

const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Uploads `body` to `scratch` for `owner` as the browser would, then settles. */
async function upload(t: Demo, owner: Id<"users">, body = "hello") {
  const { id } = await t.run((ctx) =>
    objects.createUpload(ctx, {
      store: "scratch",
      owner,
      contentType: "text/plain",
      size: body.length,
      expiresAt: Date.now() + 10 * MINUTE,
    }),
  );
  const storageId = await storeFile(t, body, "text/plain");
  await t.run((ctx) => objects.completeUpload(ctx, { id, storageId }));
  await settle(t);
  return id;
}

const activity = (t: Demo) =>
  t.run((ctx) => ctx.db.query("activity").collect());

describe("hooks", () => {
  test("an upload that becomes ready writes one uploaded row for its owner", async () => {
    const t = setup();
    const { id: person } = await signUp(t);
    const id = await upload(t, person);
    const uploaded = (await activity(t)).filter((r) => r.kind === "uploaded");
    expect(uploaded).toHaveLength(1);
    expect(uploaded[0]).toMatchObject({
      owner: person,
      objectId: id,
      store: "scratch",
      size: 5,
    });
  });

  test("a replacement writes replaced", async () => {
    const t = setup();
    const { id: person } = await signUp(t);
    const id = await upload(t, person);
    const expiresAt = (await t.run((ctx) => objects.get(ctx, id)))?.expiresAt;
    await t.run((ctx) =>
      objects.replace(ctx, id, {
        contentType: "text/plain",
        size: 11,
        expiresAt,
      }),
    );
    const storageId = await storeFile(t, "hello again", "text/plain");
    await t.run((ctx) => objects.completeUpload(ctx, { id, storageId }));
    await settle(t);
    const rows = await activity(t);
    expect(rows.filter((r) => r.kind === "replaced")).toMatchObject([
      { owner: person, objectId: id, store: "scratch", size: 11 },
    ]);
    expect(rows.filter((r) => r.kind === "uploaded")).toHaveLength(1);
  });

  test("a delete writes deleted", async () => {
    const t = setup();
    const { id: person } = await signUp(t);
    const id = await upload(t, person);
    await t.run((ctx) => objects.delete(ctx, id));
    await settle(t);
    const deleted = (await activity(t)).filter((r) => r.kind === "deleted");
    expect(deleted).toHaveLength(1);
    expect(deleted[0]).toMatchObject({
      owner: person,
      objectId: id,
      store: "scratch",
    });
    expect(deleted[0]?.size).toBeUndefined();
  });

  test("expiry writes deleted", async () => {
    const t = setup();
    const { id: person } = await signUp(t);
    const id = await upload(t, person);
    expect((await activity(t)).map((r) => r.kind)).toEqual(["uploaded"]);
    // Runs the object's expiry, then its tombstone's purge.
    await drain(t);
    expect(await t.run((ctx) => objects.get(ctx, id))).toBeNull();
    expect((await activity(t)).map((r) => r.kind)).toEqual([
      "uploaded",
      "deleted",
    ]);
  });

  test("an owner that isn't a person is skipped", async () => {
    const t = setup();
    const event = {
      id: "x",
      store: "scratch",
      key: "k",
      owner: "not-a-user",
    } as const;
    await t.mutation(internal.hooks.uploaded, {
      ...event,
      size: 1,
      contentType: "text/plain",
      replaced: false,
      completedBy: "app",
    } as never);
    await t.mutation(internal.hooks.deleted, event as never);
    expect(await activity(t)).toEqual([]);
  });
});

describe("activity.mine", () => {
  test("mine lists only the caller's rows, newest first", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    await upload(t, a.id, "first");
    vi.advanceTimersByTime(1000);
    await upload(t, b.id, "theirs");
    vi.advanceTimersByTime(1000);
    const second = await upload(t, a.id, "second");
    const mine = await a.as.query(api.activity.mine, {});
    expect(mine.every((r) => r.objectId !== undefined)).toBe(true);
    const uploads = mine.filter((r) => r.kind === "uploaded");
    expect(uploads.map((r) => r.size)).toEqual([6, 5]);
    expect(uploads[0]?.objectId).toBe(second);
    const all = await activity(t);
    const theirs = all.filter((r) => r.owner === b.id).map((r) => r._id);
    expect(theirs.length).toBeGreaterThan(0);
    for (const row of mine) expect(theirs).not.toContain(row.id);
    const ats = mine.map((r) => r.at);
    expect(ats).toEqual([...ats].sort((x, y) => y - x));
  });

  test("mine keeps the latest 30", async () => {
    const t = setup();
    const { id, as } = await signUp(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 35; i++) {
        await ctx.db.insert("activity", {
          owner: id,
          objectId: `o${i}`,
          kind: "uploaded",
          store: "scratch",
          size: i,
          at: 1000 + i,
        });
      }
    });
    const mine = await as.query(api.activity.mine, {});
    expect(mine).toHaveLength(30);
    expect(mine[0]?.objectId).toBe("o34");
    expect(mine[29]?.objectId).toBe("o5");
  });

  test("mine refuses when signed out", async () => {
    const t = setup();
    await expect(t.query(api.activity.mine, {})).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });
});
