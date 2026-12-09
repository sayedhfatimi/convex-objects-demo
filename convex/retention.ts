import type { ObjectId } from "@sayedhfatimi/convex-objects";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { rateLimiter } from "./limits";
import { objects } from "./objects";

export const RETENTION_MS = 24 * 60 * 60 * 1000;
export const MAX_ROUNDS = 50;
const BATCH = 100;
/** What `deleteMany` takes from one mutation. */
const MAX_DELETE = 500;
/** The statuses the component's `delete` acts on. */
const LIVE = new Set(["pending", "ready", "replacing"]);

/** The person's live objects in every store, at most `MAX_DELETE`. */
async function liveObjects(
  ctx: MutationCtx,
  person: Id<"users">,
): Promise<ObjectId[]> {
  const ids: ObjectId[] = [];
  let cursor: string | null = null;
  for (;;) {
    const { page, isDone, continueCursor } = await objects.list(ctx, {
      owner: person,
      paginationOpts: { numItems: BATCH, cursor },
    });
    for (const o of page) if (LIVE.has(o.status)) ids.push(o.id);
    if (isDone || ids.length >= MAX_DELETE) return ids.slice(0, MAX_DELETE);
    cursor = continueCursor;
  }
}

/**
 * One step towards erasing a person: their live objects, then their
 * activity and move rows, then their sessions, username, limits and `users`
 * row, which go together, last. The component's deletes finish on their
 * own; an `onDeleted` that lands after the row is gone is skipped by the
 * hook, and one that lands before is deleted with the rest.
 */
async function erasePerson(
  ctx: MutationCtx,
  person: Doc<"users">,
): Promise<void> {
  const live = await liveObjects(ctx, person._id);
  if (live.length > 0) {
    await objects.deleteMany(ctx, live);
    return;
  }

  for (const table of ["activity", "moves"] as const) {
    const rows = await ctx.db
      .query(table)
      .withIndex("by_owner", (q) => q.eq("owner", person._id))
      .take(BATCH);
    for (const r of rows) await ctx.db.delete(table, r._id);
    if (rows.length === BATCH) return;
  }

  // Convex Auth deletes a session row only on sign-out, reuse detection or
  // revocation, never on expiry, so revoke them here.
  const sessions = await ctx.runQuery(components.auth.public.listSessions, {
    userId: person._id,
  });
  if (sessions.length > 0) {
    await ctx.runMutation(components.auth.public.revokeSessions, {
      sessionIds: sessions.map((s) => s.sessionId),
    });
  }
  await ctx.runMutation(components.authUsername.public.deleteUsername, {
    userId: person._id,
  });
  for (const limit of [
    "writes",
    "uploadsPerPerson",
    "movesPerPerson",
  ] as const) {
    await rateLimiter.reset(ctx, limit, { key: person._id });
  }
  await ctx.db.delete("users", person._id);
}

/** Deletes one batch of activity rows older than `cutoff`; whether more are left. */
async function purgeActivity(
  ctx: MutationCtx,
  cutoff: number,
): Promise<boolean> {
  const old = await ctx.db
    .query("activity")
    .withIndex("by_at", (q) => q.lt("at", cutoff))
    .take(BATCH);
  for (const r of old) await ctx.db.delete("activity", r._id);
  return old.length === BATCH;
}

/**
 * Erases people older than 24 hours, one step per mutation, rescheduling
 * itself until nothing is left or `MAX_ROUNDS` is reached; when nobody is
 * due, purges activity rows older than 24 hours the same way. A person whose
 * step throws is skipped (`after` and `afterId` move past them, and only
 * them, even among people created at the same instant) so they cannot block
 * the others; the next run, which starts without `after`, retries.
 */
export const run = internalMutation({
  args: {
    round: v.optional(v.number()),
    after: v.optional(v.number()),
    afterId: v.optional(v.id("users")),
  },
  returns: v.null(),
  handler: async (ctx, { round = 0, after, afterId }) => {
    if (round >= MAX_ROUNDS) return null;
    const cutoff = Date.now() - RETENTION_MS;
    const skipped = afterId ? await ctx.db.get("users", afterId) : null;
    // `by_createdAt` ends in `_creationTime`, so people created at the same
    // instant come in a fixed order and `skipped` marks where to resume.
    let due: Doc<"users"> | null = null;
    for await (const u of ctx.db
      .query("users")
      .withIndex("by_createdAt", (q) =>
        q
          .gte("createdAt", after ?? Number.NEGATIVE_INFINITY)
          .lt("createdAt", cutoff),
      )) {
      if (
        skipped &&
        u.createdAt === skipped.createdAt &&
        u._creationTime <= skipped._creationTime
      ) {
        continue;
      }
      due = u;
      break;
    }
    let next: { after: number; afterId: Id<"users"> } | undefined =
      after === undefined || !afterId ? undefined : { after, afterId };
    if (!due) {
      if (await purgeActivity(ctx, cutoff)) {
        await ctx.scheduler.runAfter(0, internal.retention.run, {
          round: round + 1,
          ...next,
        });
      }
      return null;
    }
    try {
      await erasePerson(ctx, due);
    } catch (e) {
      const code =
        e instanceof ConvexError && typeof e.data?.code === "string"
          ? e.data.code
          : "ERROR";
      console.warn(`retention: skipped person ${due._id}: ${code}`);
      next = { after: due.createdAt, afterId: due._id };
    }
    await ctx.scheduler.runAfter(0, internal.retention.run, {
      round: round + 1,
      ...next,
    });
    return null;
  },
});
