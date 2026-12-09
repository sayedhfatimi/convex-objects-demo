/// <reference types="vite/client" />
import type { ObjectId } from "@sayedhfatimi/convex-objects";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { rateLimiter } from "./limits";
import { objects } from "./objects";
import { type Demo, settle, setup, signUp, storeFile } from "./test.setup";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

type Caller = Awaited<ReturnType<typeof signUp>>["as"];

/** Starts an upload of `body` as the page does; `declared` may lie about it. */
async function start(
  as: Caller,
  body: string,
  declared: { store?: "scratch" | "shelf"; contentType?: string } = {},
) {
  const { id } = await as.mutation(api.uploads.start, {
    store: declared.store ?? "scratch",
    contentType: declared.contentType ?? "text/plain",
    size: body.length,
    name: `${body}.txt`,
    expiry: 10,
  });
  return id as ObjectId;
}

/** Starts, stores and finishes an upload, then settles. */
async function upload(
  t: Demo,
  as: Caller,
  body: string,
  declared: { store?: "scratch" | "shelf"; contentType?: string } = {},
) {
  const id = await start(as, body, declared);
  const storageId = await storeFile(t, body, "text/plain");
  await as.mutation(api.uploads.finish, { id, storageId });
  await settle(t);
  return id;
}

const info = (t: Demo, id: string) =>
  t.run((ctx) => objects.get(ctx, id as ObjectId));

const everything = (t: Demo, owner: Id<"users">) =>
  t.run(
    async (ctx) =>
      (
        await objects.list(ctx, {
          owner,
          paginationOpts: { numItems: 100, cursor: null },
        })
      ).page,
  );

describe("files.mine", () => {
  test("mine lists the caller's objects with tombstones and failures, newest first, and no one else's", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const ready = await upload(t, a.as, "first");
    vi.advanceTimersByTime(1000);
    const failed = await upload(t, a.as, "lying", { contentType: "image/png" });
    vi.advanceTimersByTime(1000);
    const deleted = await upload(t, a.as, "second");
    await a.as.mutation(api.files.remove, { id: deleted });
    await settle(t);
    vi.advanceTimersByTime(1000);
    await upload(t, b.as, "theirs");
    vi.advanceTimersByTime(1000);
    const pending = await start(a.as, "pending", { store: "shelf" });

    const mine = await a.as.query(api.files.mine, {});
    expect(mine.objects.map((o) => o.id)).toEqual([
      pending,
      deleted,
      failed,
      ready,
    ]);
    expect(mine.objects[0]).toMatchObject({
      store: "shelf",
      status: "pending",
      size: 7,
      contentType: "text/plain",
      name: "pending.txt",
    });
    expect(mine.objects[1]).toMatchObject({ status: "deleted" });
    expect(mine.objects[1]?.deletedAt).toBeTypeOf("number");
    expect(mine.objects[2]?.status).toBe("failed");
    // A failed upload was never verified: its declared size isn't shown.
    expect(mine.objects[2]?.size).toBeUndefined();
    expect(mine.objects[2]?.failure).toMatch(/declared as image\/png/);
    expect(mine.objects[3]).toMatchObject({
      status: "ready",
      size: 5,
      name: "first.txt",
    });
    expect(mine.objects[3]?.expiresAt).toBeTypeOf("number");
    // As the component's quota counts: live rows, pending ones included.
    expect(mine.usage).toEqual({
      scratch: { count: 1, bytes: 5 },
      shelf: { count: 1, bytes: 7 },
    });
    const theirs = await b.as.query(api.files.mine, {});
    expect(theirs.objects).toHaveLength(1);
    expect(theirs.objects[0]?.name).toBe("theirs.txt");
  });

  test("mine refuses a signed-out caller", async () => {
    const t = setup();
    await expect(t.query(api.files.mine, {})).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });
});

describe("files.link", () => {
  test("link returns a URL for a ready object of the caller and null for a pending one", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const ready = await upload(t, as, "hello");
    const pending = await start(as, "later");
    const url = await as.query(api.files.link, { id: ready, at: Date.now() });
    expect(url).toBeTypeOf("string");
    expect(
      await as.query(api.files.link, { id: pending, at: Date.now() }),
    ).toBeNull();
  });

  test("link refuses another person's object and a malformed id", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const id = await upload(t, a.as, "hello");
    for (const bad of [id, "nope", b.id as string]) {
      await expect(
        b.as.query(api.files.link, { id: bad, at: Date.now() }),
      ).rejects.toMatchObject({ data: { code: "NOT_YOURS" } });
    }
  });

  test("linkWith expiring throws CAPABILITY expiringLinks", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const id = await upload(t, as, "hello");
    await expect(
      as.query(api.files.linkWith, { id, ask: "expiring" }),
    ).rejects.toMatchObject({
      data: { code: "CAPABILITY", capability: "expiringLinks" },
    });
  });

  test("linkWith filename throws CAPABILITY responseOverrides", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const id = await upload(t, as, "hello");
    await expect(
      as.query(api.files.linkWith, { id, ask: "filename" }),
    ).rejects.toMatchObject({
      data: { code: "CAPABILITY", capability: "responseOverrides" },
    });
  });

  test("linkWith refuses another person's object", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const id = await upload(t, a.as, "hello");
    await expect(
      b.as.query(api.files.linkWith, { id, ask: "expiring" }),
    ).rejects.toMatchObject({ data: { code: "NOT_YOURS" } });
  });
});

describe("files.remove", () => {
  test("remove makes a tombstone and fires deleted", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    const id = await upload(t, as, "hello");
    await as.mutation(api.files.remove, { id });
    await settle(t);
    expect((await info(t, id))?.status).toBe("deleted");
    const kinds = (await as.query(api.activity.mine, {})).map((r) => r.kind);
    expect(kinds).toEqual(["deleted", "uploaded"]);
    expect(
      await t.run((ctx) =>
        ctx.db
          .query("activity")
          .withIndex("by_owner", (q) => q.eq("owner", person))
          .collect(),
      ),
    ).toHaveLength(2);
  });

  test("remove refuses another person's object without touching it", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const id = await upload(t, a.as, "hello");
    for (const bad of [id, "nope"]) {
      await expect(
        b.as.mutation(api.files.remove, { id: bad }),
      ).rejects.toMatchObject({ data: { code: "NOT_YOURS" } });
    }
    await settle(t);
    expect((await info(t, id))?.status).toBe("ready");
  });
});

describe("files.note", () => {
  test("note refuses a signed-out caller, an index out of range and a person past uploadsPerPerson before writing anything", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    await expect(t.action(api.files.note, { note: 0 })).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
    await expect(as.action(api.files.note, { note: 3 })).rejects.toThrow();
    await t.run((ctx) =>
      rateLimiter.limit(ctx, "uploadsPerPerson", { key: person, count: 40 }),
    );
    const daily = () =>
      t.run(
        async (ctx) => (await rateLimiter.getValue(ctx, "uploadsDaily")).value,
      );
    const before = await daily();
    await expect(as.action(api.files.note, { note: 1 })).rejects.toMatchObject({
      data: { code: "YOUR_DAILY_LIMIT" },
    });
    expect(await daily()).toBe(before);
    expect(await everything(t, person)).toEqual([]);
  });
});

describe("writes", () => {
  test("finish, remove, replace, move and note each take a writes token", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    const ready = await upload(t, as, "hello");
    const pending = await start(as, "later");
    const storageId = await storeFile(t, "later", "text/plain");
    // Empties the person's bucket, into debt so no refill frees a token.
    await t.run((ctx) =>
      rateLimiter.limit(ctx, "writes", {
        key: person,
        count: 10,
        reserve: true,
      }),
    );
    const calls = [
      () => as.mutation(api.uploads.finish, { id: pending, storageId }),
      () => as.mutation(api.files.remove, { id: ready }),
      () =>
        as.mutation(api.uploads.replace, {
          id: ready,
          contentType: "text/plain",
          size: 3,
        }),
      () => as.mutation(api.files.move, { id: ready }),
      () => as.action(api.files.note, { note: 0 }),
    ];
    for (const call of calls) {
      await expect(call()).rejects.toMatchObject({
        data: { code: "TOO_FAST" },
      });
    }
    expect((await info(t, ready))?.status).toBe("ready");
    expect((await info(t, pending))?.status).toBe("pending");
  });
});
