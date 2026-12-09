import { type ObjectInfo, vObjectInfo } from "@sayedhfatimi/convex-objects";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation, mutation, query } from "./_generated/server";
import { NOTES } from "./constants";
import { DAILY_LIMIT, NOT_YOURS, refuse, YOUR_DAILY_MOVES } from "./errors";
import { owns, signedIn, throttle } from "./guard";
import { rateLimiter } from "./limits";
import { objects } from "./objects";
import { checkUploads, spendUploads } from "./uploads";

const STORES = ["scratch", "shelf"] as const;
/** The statuses the component's quota counts. */
const COUNTED = new Set(["pending", "ready", "replacing"]);

const vUsage = v.object({ count: v.number(), bytes: v.number() });
const vRow = v.object({
  id: v.string(),
  store: v.string(),
  status: vObjectInfo.fields.status,
  size: v.optional(v.number()),
  contentType: v.optional(v.string()),
  name: v.optional(v.string()),
  createdAt: v.number(),
  expiresAt: v.optional(v.number()),
  failure: v.optional(v.string()),
  deletedAt: v.optional(v.number()),
});

/**
 * A pending object's size as declared at `uploads.start`; otherwise the
 * verified size, if any (a failed upload's declared size is never shown).
 */
function sizeOf(o: ObjectInfo): number | undefined {
  const declared = o.metadata?.declaredSize;
  if (o.status === "pending" && typeof declared === "number") return declared;
  return o.size;
}

/** What the register shows of an object: never its key or etag. */
function row(o: ObjectInfo) {
  const name = o.metadata?.name;
  return {
    id: o.id,
    store: o.store,
    status: o.status,
    size: sizeOf(o),
    contentType: o.contentType,
    name: typeof name === "string" ? name : undefined,
    createdAt: o.createdAt,
    expiresAt: o.expiresAt,
    failure: o.failure,
    deletedAt: o.deletedAt,
  };
}

// #region mine
/**
 * The caller's objects, newest first, tombstones and failures included, and
 * what each store's quota counts. The component lists oldest first, by
 * store; under the upload limits a person holds far fewer than 100 rows
 * inside an hour of tombstones.
 */
export const mine = query({
  args: {},
  returns: v.object({
    objects: v.array(vRow),
    usage: v.object({ scratch: vUsage, shelf: vUsage }),
  }),
  handler: async (ctx) => {
    const person = await signedIn(ctx);
    const { page } = await objects.list(ctx, {
      owner: person,
      paginationOpts: { numItems: 100, cursor: null },
    });
    const usage = {
      scratch: { count: 0, bytes: 0 },
      shelf: { count: 0, bytes: 0 },
    };
    for (const o of page) {
      const store = STORES.find((s) => s === o.store);
      if (!store || !COUNTED.has(o.status)) continue;
      usage[store].count += 1;
      usage[store].bytes += sizeOf(o) ?? 0;
    }
    const newest = [...page].sort((x, y) => y.createdAt - x.createdAt);
    return { objects: newest.map(row), usage };
  },
});
// #endregion

// #region link
/** A download link for the caller's own ready object; `null` until then. */
export const link = query({
  args: { id: v.string(), at: v.number() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { id, at }) => {
    const person = await signedIn(ctx);
    const info = await owns(ctx, person, id);
    // `at` is the page's `useTimeBucket()`, so the link is fresh as it ticks.
    return await objects.downloadUrl(ctx, info.id, { at });
  },
});
// #endregion

// #region capabilities
/**
 * Asks for what Convex storage can't do. The component throws
 * `CAPABILITY` rather than quietly handing back a plain link.
 */
export const linkWith = query({
  args: {
    id: v.string(),
    ask: v.union(v.literal("expiring"), v.literal("filename")),
  },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { id, ask }) => {
    const person = await signedIn(ctx);
    const info = await owns(ctx, person, id);
    return await objects.downloadUrl(
      ctx,
      info.id,
      ask === "expiring" ? { ttl: "5m" } : { filename: "report.txt" },
    );
  },
});
// #endregion

// #region remove
/** Deletes the caller's own object: a tombstone for an hour, then gone. */
export const remove = mutation({
  args: { id: v.string() },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const person = await signedIn(ctx);
    await throttle(ctx, person);
    const info = await owns(ctx, person, id);
    await objects.delete(ctx, info.id);
    return null;
  },
});
// #endregion

// #region note
/** Writes a fixed text object from the server, registered in one step. */
export const note = action({
  args: { note: v.union(...NOTES.map((_, i) => v.literal(i))) },
  returns: v.string(),
  handler: async (ctx, { note }): Promise<string> => {
    const person = await signedIn(ctx);
    const body = NOTES[note] ?? "";
    // The limits are taken in a mutation first, and stay spent if `put` fails.
    // Its bytes are spent by the `onUploaded` hook once `put` has stored them.
    await ctx.runMutation(internal.files.noteBudget, {
      person,
      size: new TextEncoder().encode(body).length,
    });
    // No `expiresAt`: the store's `expireAfter` (10 minutes) ends it.
    return await objects.put(ctx, {
      store: "scratch",
      owner: person,
      body,
      contentType: "text/plain",
      metadata: { name: "note.txt" },
    });
  },
});
// #endregion

/** A note's `writes` token and upload link, refused before any write. */
export const noteBudget = internalMutation({
  args: { person: v.id("users"), size: v.number() },
  returns: v.null(),
  handler: async (ctx, { person, size }) => {
    await throttle(ctx, person);
    await checkUploads(ctx, person);
    await spendUploads(ctx, person, size);
    return null;
  },
});

const vJob = v.object({
  id: v.string(),
  kind: v.string(),
  status: v.union(v.literal("running"), v.literal("done"), v.literal("failed")),
  progress: v.object({
    objects: v.number(),
    bytes: v.number(),
    failed: v.number(),
    skipped: v.optional(v.number()),
  }),
  error: v.optional(v.string()),
  createdAt: v.number(),
  finishedAt: v.optional(v.number()),
});

// #region move
/**
 * Moves the caller's ready object to the other store. The id stays: the
 * same row is repointed once the bytes are verified there, keeping its
 * metadata and `expiresAt`. Returns the job's id.
 */
export const move = mutation({
  args: { id: v.string() },
  returns: v.string(),
  handler: async (ctx, { id }) => {
    const person = await signedIn(ctx);
    await throttle(ctx, person);
    const info = await owns(ctx, person, id);
    const mine = await rateLimiter.check(ctx, "movesPerPerson", {
      key: person,
    });
    if (!mine.ok) refuse("YOUR_DAILY_LIMIT", YOUR_DAILY_MOVES);
    const daily = await rateLimiter.check(ctx, "movesDaily");
    if (!daily.ok) refuse("DAILY_LIMIT", DAILY_LIMIT);
    // No `bytesDaily` here: a move repoints the row, deletes the source's
    // bytes and fires no `onUploaded`, so nothing charges it to the day's
    // bytes. What it streams is bounded by `movesPerPerson` and `movesDaily`
    // times `maxSize` (1 MB): 20 MB per person and 500 MB in all per day.
    // The component refuses an object that isn't ready (`NOT_READY`).
    const jobId = await objects.move(ctx, {
      from: info.id,
      to: { store: info.store === "scratch" ? "shelf" : "scratch" },
    });
    await rateLimiter.limit(ctx, "movesPerPerson", { key: person });
    await rateLimiter.limit(ctx, "movesDaily");
    await ctx.db.insert("moves", {
      owner: person,
      jobId,
      objectId: info.id,
      at: Date.now(),
    });
    return jobId;
  },
});

/** A move's progress, for the person who started it only. */
export const job = query({
  args: { jobId: v.string() },
  returns: v.union(vJob, v.null()),
  handler: async (ctx, { jobId }) => {
    const person = await signedIn(ctx);
    const started = await ctx.db
      .query("moves")
      .withIndex("by_job", (q) => q.eq("jobId", jobId))
      .unique();
    if (started?.owner !== person) refuse("NOT_YOURS", NOT_YOURS);
    return await objects.job(ctx, jobId);
  },
});
// #endregion
