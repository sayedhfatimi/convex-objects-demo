/// <reference types="vite/client" />
import type { ObjectId } from "@sayedhfatimi/convex-objects";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { rateLimiter } from "./limits";
import { objects } from "./objects";
import { MAX_ROUNDS, RETENTION_MS } from "./retention";
import {
  type Demo,
  drain,
  settle,
  setup,
  signUp,
  storeFile,
} from "./test.setup";

const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

type Person = Awaited<ReturnType<typeof signUp>>;

const text = (store: "scratch" | "shelf") => ({
  store,
  contentType: "text/plain",
  size: 5,
  name: "hello.txt",
  expiry: 10 as const,
});

/** A ready object in scratch and a pending upload in shelf. */
async function holdings(t: Demo, p: Person) {
  const { id } = await p.as.mutation(api.uploads.start, text("scratch"));
  const storageId = await storeFile(t, "hello", "text/plain");
  await p.as.mutation(api.uploads.finish, { id, storageId });
  await settle(t);
  const pending = await p.as.mutation(api.uploads.start, text("shelf"));
  // A move's record; the transfer itself can't run under convex-test.
  await t.run((ctx) =>
    ctx.db.insert("moves", {
      owner: p.id,
      jobId: "job",
      objectId: id,
      at: Date.now(),
    }),
  );
  return { ready: id as ObjectId, pending: pending.id as ObjectId };
}

const age = (t: Demo, id: Id<"users">, ms: number) =>
  t.run((ctx) => ctx.db.patch("users", id, { createdAt: Date.now() - ms }));

const exists = (t: Demo, id: Id<"users">) =>
  t.run(async (ctx) => (await ctx.db.get("users", id)) !== null);

const rows = (t: Demo, table: "activity" | "moves", owner: Id<"users">) =>
  t.run((ctx) =>
    ctx.db
      .query(table)
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .collect(),
  );

const live = (t: Demo, owner: Id<"users">) =>
  t.run(async (ctx) => {
    const { page } = await objects.list(ctx, {
      owner,
      paginationOpts: { numItems: 100, cursor: null },
    });
    return page.filter((o) =>
      ["pending", "ready", "replacing", "deleting"].includes(o.status),
    );
  });

const sessions = (t: Demo, id: Id<"users">) =>
  t.run((ctx) =>
    ctx.runQuery(components.auth.public.listSessions, { userId: id }),
  );

const username = (t: Demo, id: Id<"users">) =>
  t.run((ctx) =>
    ctx.runQuery(components.authUsername.public.getUsername, { userId: id }),
  );

const uploadsLeft = (t: Demo, id: Id<"users">) =>
  t.run(
    async (ctx) =>
      (await rateLimiter.getValue(ctx, "uploadsPerPerson", { key: id })).value,
  );

describe("retention", () => {
  test("a 25-hour-old person is erased with their objects, activity, moves, username and sessions", async () => {
    const t = setup();
    const a = await signUp(t); // will be erased
    const b = await signUp(t);
    await holdings(t, a);
    await holdings(t, b);
    expect(await live(t, a.id)).toHaveLength(2);
    expect(await rows(t, "activity", a.id)).toHaveLength(1);
    expect(await rows(t, "moves", a.id)).toHaveLength(1);
    expect(await username(t, a.id)).not.toBeNull();
    expect((await sessions(t, a.id)).length).toBeGreaterThan(0);
    expect(await uploadsLeft(t, a.id)).toBe(38);

    await age(t, a.id, RETENTION_MS + HOUR);
    await t.mutation(internal.retention.run, {});
    await drain(t);

    expect(await exists(t, a.id)).toBe(false);
    expect(await live(t, a.id)).toHaveLength(0);
    expect(await rows(t, "activity", a.id)).toHaveLength(0);
    expect(await rows(t, "moves", a.id)).toHaveLength(0);
    expect(await username(t, a.id)).toBeNull();
    expect(await sessions(t, a.id)).toHaveLength(0);
    // The person's limit rows are gone: a fresh key reads full.
    expect(await uploadsLeft(t, a.id)).toBe(40);
    // b is younger and keeps everything of theirs.
    expect(await exists(t, b.id)).toBe(true);
    expect(await username(t, b.id)).not.toBeNull();
    expect((await sessions(t, b.id)).length).toBeGreaterThan(0);
    expect(await rows(t, "moves", b.id)).toHaveLength(1);
    expect((await rows(t, "activity", b.id)).length).toBeGreaterThan(0);
  });

  test("a 23-hour-old person is untouched", async () => {
    const t = setup();
    const a = await signUp(t);
    const { ready } = await holdings(t, a);
    await age(t, a.id, RETENTION_MS - HOUR);
    await t.mutation(internal.retention.run, {});
    await t.finishInProgressScheduledFunctions();
    expect(await exists(t, a.id)).toBe(true);
    expect(await live(t, a.id)).toHaveLength(2);
    const info = await t.run((ctx) => objects.get(ctx, ready));
    expect(info?.status).toBe("ready");
    expect(await rows(t, "activity", a.id)).toHaveLength(1);
    expect(await rows(t, "moves", a.id)).toHaveLength(1);
    expect(await username(t, a.id)).not.toBeNull();
    expect((await sessions(t, a.id)).length).toBeGreaterThan(0);
  });

  test("old activity rows are purged when nobody is due, the recent kept", async () => {
    const t = setup();
    const a = await signUp(t);
    await t.run(async (ctx) => {
      // More than one batch, so the purge reschedules itself.
      for (let i = 0; i < 250; i++) {
        await ctx.db.insert("activity", {
          owner: a.id,
          objectId: `old-${i}`,
          kind: "uploaded",
          store: "scratch",
          at: Date.now() - RETENTION_MS - 1000 - i,
        });
      }
      await ctx.db.insert("activity", {
        owner: a.id,
        objectId: "recent",
        kind: "uploaded",
        store: "scratch",
        at: Date.now() - RETENTION_MS + HOUR,
      });
    });
    await t.mutation(internal.retention.run, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await rows(t, "activity", a.id);
    expect(left.map((r) => r.objectId)).toEqual(["recent"]);
    expect(await exists(t, a.id)).toBe(true);
  });

  test("a run stops at MAX_ROUNDS when work never runs out", async () => {
    const t = setup();
    const extra = 10;
    await t.run(async (ctx) => {
      for (let i = 0; i < MAX_ROUNDS + extra; i++) {
        await ctx.db.insert("users", {
          createdAt: Date.now() - RETENTION_MS - 1000 - i,
        });
      }
    });
    await t.mutation(internal.retention.run, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await t.run((ctx) => ctx.db.query("users").collect());
    // One person per round, rounds 0..MAX_ROUNDS-1.
    expect(left).toHaveLength(extra);
    const runs = await t.run((ctx) =>
      ctx.db.system.query("_scheduled_functions").collect(),
    );
    // Rounds 1..MAX_ROUNDS were scheduled; round MAX_ROUNDS did nothing.
    const rounds = runs
      .filter((r) => r.name.includes("retention"))
      .map((r) => (r.args[0] as { round: number }).round);
    expect(Math.max(...rounds)).toBe(MAX_ROUNDS);
    expect(rounds).toHaveLength(MAX_ROUNDS);
  });

  test("a person whose erasure throws doesn't block a younger one", async () => {
    const t = setup();
    const stuck = await signUp(t);
    const young = await signUp(t);
    const fresh = await signUp(t);
    await age(t, stuck.id, RETENTION_MS + 2 * HOUR);
    await age(t, young.id, RETENTION_MS + HOUR);
    const list = objects.list.bind(objects);
    const spy = vi
      .spyOn(objects, "list")
      .mockImplementation(async (ctx, args) => {
        if (args.owner === stuck.id) throw new Error("stuck");
        return await list(ctx, args);
      });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await t.mutation(internal.retention.run, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(`skipped person ${stuck.id}`),
      );
    } finally {
      spy.mockRestore();
      warn.mockRestore();
    }
    expect(await exists(t, young.id)).toBe(false);
    expect(await exists(t, stuck.id)).toBe(true);
    expect(await exists(t, fresh.id)).toBe(true);
  });
});
