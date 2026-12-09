import { vDeletedEvent, vUploadedEvent } from "@sayedhfatimi/convex-objects";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { rateLimiter } from "./limits";

/** The event's owner as a living `users` id, or null (not one of ours). */
async function person(
  ctx: MutationCtx,
  owner: string,
): Promise<Id<"users"> | null> {
  const id = ctx.db.normalizeId("users", owner);
  return id && (await ctx.db.get("users", id)) ? id : null;
}

// #region hooks
export const uploaded = internalMutation({
  args: vUploadedEvent,
  returns: v.null(),
  handler: async (ctx, event) => {
    // The real stored size, not the declared one. `reserve` lets the day's
    // bytes go into debt (it never refuses or throws past capacity), so the
    // next upload link is refused until the window refills.
    await rateLimiter.limit(ctx, "bytesDaily", {
      count: event.size,
      reserve: true,
    });
    const owner = await person(ctx, event.owner);
    if (!owner) return null;
    await ctx.db.insert("activity", {
      owner,
      objectId: event.id,
      kind: event.replaced ? "replaced" : "uploaded",
      store: event.store,
      size: event.size,
      at: Date.now(),
    });
    return null;
  },
});

export const deleted = internalMutation({
  args: vDeletedEvent,
  returns: v.null(),
  handler: async (ctx, event) => {
    const owner = await person(ctx, event.owner);
    if (!owner) return null;
    await ctx.db.insert("activity", {
      owner,
      objectId: event.id,
      kind: "deleted",
      store: event.store,
      at: Date.now(),
    });
    return null;
  },
});
// #endregion
