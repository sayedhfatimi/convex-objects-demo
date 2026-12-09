/// <reference types="vite/client" />
import type { ObjectId } from "@sayedhfatimi/convex-objects";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { BAD_TYPE } from "./errors";
import { rateLimiter } from "./limits";
import { objects } from "./objects";
import {
  type Demo,
  fileExists,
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

type Caller = Awaited<ReturnType<typeof signUp>>["as"];

const text = (body: string) => ({
  store: "scratch" as const,
  contentType: "text/plain",
  size: body.length,
  name: "hello.txt",
  expiry: 10 as const,
});

/** Starts, stores and finishes an upload as the page does, then settles. */
async function upload(
  t: Demo,
  as: Caller,
  body = "hello",
  expiry: 2 | 5 | 10 = 10,
) {
  const { id } = await as.mutation(api.uploads.start, {
    ...text(body),
    expiry,
  });
  const storageId = await storeFile(t, body, "text/plain");
  await as.mutation(api.uploads.finish, { id, storageId });
  await settle(t);
  return { id: id as ObjectId, storageId };
}

const info = (t: Demo, id: string) =>
  t.run((ctx) => objects.get(ctx, id as ObjectId));

const spent = (t: Demo, name: "uploadsDaily" | "bytesDaily") =>
  t.run(async (ctx) => (await rateLimiter.getValue(ctx, name)).value);

const activity = (t: Demo, owner: Id<"users">) =>
  t.run((ctx) =>
    ctx.db
      .query("activity")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect(),
  );

describe("uploads", () => {
  test("start then finish makes a ready object owned by the caller, with expiresAt at most 10 minutes out", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    const startedAt = Date.now();
    const { id: objectId, target } = await as.mutation(api.uploads.start, {
      ...text("hello"),
      name: "x".repeat(200),
    });
    expect(target.kind).toBe("convex");
    const storageId = await storeFile(t, "hello", "text/plain");
    await as.mutation(api.uploads.finish, { id: objectId, storageId });
    await settle(t);
    const row = await info(t, objectId);
    expect(row).toMatchObject({
      owner: person,
      status: "ready",
      store: "scratch",
      size: 5,
      contentType: "text/plain",
    });
    expect(row?.metadata).toEqual({ name: "x".repeat(80), declaredSize: 5 });
    expect(row?.expiresAt).toBeGreaterThan(startedAt);
    expect(row?.expiresAt).toBeLessThanOrEqual(startedAt + 10 * MINUTE);
  });

  test("a content type over 100 characters is refused by start and replace, spending nothing", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const { id } = await upload(t, as);
    const long = `text/plain; x=${"a".repeat(100)}`;
    const uploads = await spent(t, "uploadsDaily");
    const bytes = await spent(t, "bytesDaily");
    await expect(
      as.mutation(api.uploads.start, { ...text("hello"), contentType: long }),
    ).rejects.toMatchObject({
      data: { code: "TYPE_REFUSED", message: BAD_TYPE },
    });
    await expect(
      as.mutation(api.uploads.replace, { id, contentType: long, size: 5 }),
    ).rejects.toMatchObject({
      data: { code: "TYPE_REFUSED", message: BAD_TYPE },
    });
    expect(await spent(t, "uploadsDaily")).toBe(uploads);
    expect(await spent(t, "bytesDaily")).toBe(bytes);
    expect((await info(t, id))?.status).toBe("ready");
  });

  test("a name is cut at 80 characters without splitting an emoji", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const { id } = await as.mutation(api.uploads.start, {
      ...text("hello"),
      name: `${"x".repeat(79)}\u{1F600}tail`,
    });
    expect((await info(t, id))?.metadata?.name).toBe(
      `${"x".repeat(79)}\u{1F600}`,
    );
  });

  test("a very long name of emoji keeps 80 whole emoji, even where the bound falls inside one", async () => {
    const t = setup();
    const { as } = await signUp(t);
    // 1 + 2 × 5,000 UTF-16 units: unit 160 falls inside an emoji.
    const { id } = await as.mutation(api.uploads.start, {
      ...text("hello"),
      name: `x${"\u{1F600}".repeat(5_000)}`,
    });
    expect((await info(t, id))?.metadata?.name).toBe(
      `x${"\u{1F600}".repeat(79)}`,
    );
  });

  test("a type outside accept is refused with TYPE_REFUSED and spends no daily budget", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const uploads = await spent(t, "uploadsDaily");
    const bytes = await spent(t, "bytesDaily");
    await expect(
      as.mutation(api.uploads.start, {
        ...text("<svg/>"),
        contentType: "image/svg+xml",
      }),
    ).rejects.toMatchObject({ data: { code: "TYPE_REFUSED" } });
    expect(await spent(t, "uploadsDaily")).toBe(uploads);
    expect(await spent(t, "bytesDaily")).toBe(bytes);
  });

  test("a sixth object is refused with QUOTA", async () => {
    const t = setup();
    const { as } = await signUp(t);
    for (let i = 0; i < 5; i++) {
      await as.mutation(api.uploads.start, text("hello"));
    }
    const uploads = await spent(t, "uploadsDaily");
    await expect(
      as.mutation(api.uploads.start, text("hello")),
    ).rejects.toMatchObject({ data: { code: "QUOTA" } });
    expect(await spent(t, "uploadsDaily")).toBe(uploads);
    // The other store has its own quota.
    await as.mutation(api.uploads.start, { ...text("hello"), store: "shelf" });
  });

  test("a stored file over 1 MB ends failed with the size reason and its file deleted", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const { id } = await as.mutation(api.uploads.start, {
      ...text(""),
      size: 1000,
    });
    const storageId = await storeFile(t, "a".repeat(2_000_000), "text/plain");
    await as.mutation(api.uploads.finish, { id, storageId });
    await settle(t);
    const row = await info(t, id);
    expect(row?.status).toBe("failed");
    expect(row?.failure).toMatch(/bytes is over store "scratch"'s limit of/);
    expect(await fileExists(t, storageId)).toBe(false);
  });

  test("a stored type unlike the declared one ends failed", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const { id } = await as.mutation(api.uploads.start, {
      ...text("not a png"),
      contentType: "image/png",
    });
    const storageId = await storeFile(t, "not a png", "text/plain");
    await as.mutation(api.uploads.finish, { id, storageId });
    await settle(t);
    const row = await info(t, id);
    expect(row?.status).toBe("failed");
    expect(row?.failure).toMatch(
      /stored as text\/plain, declared as image\/png/,
    );
    expect(await fileExists(t, storageId)).toBe(false);
  });

  test("finish refuses another person's upload and a malformed id with NOT_YOURS", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const { id } = await a.as.mutation(api.uploads.start, text("hello"));
    const storageId = await storeFile(t, "hello", "text/plain");
    for (const bad of [id, "nope", b.id as string]) {
      await expect(
        b.as.mutation(api.uploads.finish, { id: bad, storageId }),
      ).rejects.toMatchObject({ data: { code: "NOT_YOURS" } });
    }
    expect((await info(t, id))?.status).toBe("pending");
    await expect(
      t.mutation(api.uploads.finish, { id, storageId }),
    ).rejects.toMatchObject({ data: { code: "UNAUTHENTICATED" } });
  });

  test("replace keeps the id and the original expiresAt and fires replaced", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    const { id } = await upload(t, as, "hello", 5);
    const before = await info(t, id);
    vi.advanceTimersByTime(MINUTE);
    const { id: same, target } = await as.mutation(api.uploads.replace, {
      id,
      contentType: "text/plain",
      size: 11,
    });
    expect(same).toBe(id);
    expect(target.kind).toBe("convex");
    const storageId = await storeFile(t, "hello again", "text/plain");
    await as.mutation(api.uploads.finish, { id, storageId });
    await settle(t);
    const after = await info(t, id);
    expect(after).toMatchObject({ status: "ready", size: 11 });
    expect(after?.expiresAt).toBe(before?.expiresAt);
    const kinds = (await activity(t, person)).map((r) => r.kind);
    expect(kinds).toEqual(["uploaded", "replaced"]);
  });

  test("replacing twice never moves expiresAt later", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const { id } = await upload(t, as, "hello", 10);
    const expiresAt = (await info(t, id))?.expiresAt;
    for (const body of ["second", "third!"]) {
      vi.advanceTimersByTime(2 * MINUTE);
      await as.mutation(api.uploads.replace, {
        id,
        contentType: "text/plain",
        size: body.length,
      });
      const storageId = await storeFile(t, body, "text/plain");
      await as.mutation(api.uploads.finish, { id, storageId });
      await settle(t);
      const row = await info(t, id);
      expect(row).toMatchObject({ status: "ready", size: body.length });
      expect(row?.expiresAt).toBe(expiresAt);
    }
  });

  test("replace refuses another person's object", async () => {
    const t = setup();
    const a = await signUp(t);
    const b = await signUp(t);
    const { id } = await upload(t, a.as);
    for (const bad of [id, "nope"]) {
      await expect(
        b.as.mutation(api.uploads.replace, {
          id: bad,
          contentType: "text/plain",
          size: 3,
        }),
      ).rejects.toMatchObject({ data: { code: "NOT_YOURS" } });
    }
    expect((await info(t, id))?.status).toBe("ready");
  });

  test("at expiresAt the object becomes a tombstone and its file is gone", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const { id, storageId } = await upload(t, as, "hello", 2);
    const row = await info(t, id);
    expect(row?.status).toBe("ready");
    expect(await fileExists(t, storageId)).toBe(true);
    // Runs the expiry and its delete, not the tombstone's purge an hour on.
    await settle(t, 3 * MINUTE);
    const gone = await info(t, id);
    expect(gone?.status).toBe("deleted");
    expect(gone?.deletedAt).toBeGreaterThanOrEqual(row?.expiresAt ?? 0);
    expect(await fileExists(t, storageId)).toBe(false);
  });

  test("the 41st upload of a person's day is refused", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    await t.run((ctx) =>
      rateLimiter.limit(ctx, "uploadsPerPerson", { key: person, count: 40 }),
    );
    const uploads = await spent(t, "uploadsDaily");
    await expect(
      as.mutation(api.uploads.start, text("hello")),
    ).rejects.toMatchObject({ data: { code: "YOUR_DAILY_LIMIT" } });
    expect(await spent(t, "uploadsDaily")).toBe(uploads);
    // Someone else still can.
    const other = await signUp(t);
    await other.as.mutation(api.uploads.start, text("hello"));
  });

  test("replace past the person's daily uploads is refused, spending nothing", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    const { id } = await upload(t, as);
    await t.run((ctx) =>
      rateLimiter.limit(ctx, "uploadsPerPerson", { key: person, count: 39 }),
    );
    const uploads = await spent(t, "uploadsDaily");
    await expect(
      as.mutation(api.uploads.replace, {
        id,
        contentType: "text/plain",
        size: 3,
      }),
    ).rejects.toMatchObject({ data: { code: "YOUR_DAILY_LIMIT" } });
    expect(await spent(t, "uploadsDaily")).toBe(uploads);
    expect((await info(t, id))?.status).toBe("ready");
  });

  test("start spends one upload and no bytes; the stored size is charged once it's ready", async () => {
    const t = setup();
    const { as } = await signUp(t);
    const uploads = await spent(t, "uploadsDaily");
    const bytes = await spent(t, "bytesDaily");
    // Declares 1 byte, then stores 50: the real size is what's charged.
    const { id } = await as.mutation(api.uploads.start, {
      ...text(""),
      size: 1,
    });
    expect(await spent(t, "uploadsDaily")).toBe(uploads - 1);
    expect(await spent(t, "bytesDaily")).toBe(bytes);
    const body = "b".repeat(50);
    const storageId = await storeFile(t, body, "text/plain");
    await as.mutation(api.uploads.finish, { id, storageId });
    await settle(t);
    expect((await info(t, id))?.size).toBe(50);
    expect(await spent(t, "bytesDaily")).toBe(bytes - 50);
  });

  test("bytes charged past the day's budget leave a debt that refuses the next start, spending nothing", async () => {
    const t = setup();
    const { id: person, as } = await signUp(t);
    // The hook's charge goes into debt rather than throwing past capacity.
    await t.mutation(internal.hooks.uploaded, {
      id: "x",
      store: "scratch",
      key: "k",
      owner: person,
      size: 600_000_000,
      contentType: "text/plain",
      replaced: false,
      completedBy: "app",
    } as never);
    const bytes = await spent(t, "bytesDaily");
    expect(bytes).toBe(500_000_000 - 600_000_000);
    const uploads = await spent(t, "uploadsDaily");
    await expect(
      as.mutation(api.uploads.start, text("hello")),
    ).rejects.toMatchObject({ data: { code: "DAILY_LIMIT" } });
    expect(await spent(t, "uploadsDaily")).toBe(uploads);
    expect(await spent(t, "bytesDaily")).toBe(bytes);
  });

  test("start refuses a signed-out caller", async () => {
    const t = setup();
    await expect(
      t.mutation(api.uploads.start, text("hello")),
    ).rejects.toMatchObject({ data: { code: "UNAUTHENTICATED" } });
  });
});
