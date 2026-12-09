import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  query,
} from "./_generated/server";
import { BUSY, DAILY_LIMIT, refuse } from "./errors";
import { rateLimiter } from "./limits";

// #region new-person
export const create = internalMutation({
  args: {
    method: v.object({
      name: v.literal("usernamePassword"),
      profile: v.object({}),
    }),
  },
  returns: v.id("users"),
  handler: async (ctx: MutationCtx) => {
    // Check both before consuming either, so a burst refusal spends no
    // daily budget.
    const burst = await rateLimiter.check(ctx, "signUpBurst");
    const daily = await rateLimiter.check(ctx, "signUpDaily");
    if (!burst.ok) refuse("BUSY", BUSY);
    if (!daily.ok) refuse("DAILY_LIMIT", DAILY_LIMIT);
    await rateLimiter.limit(ctx, "signUpBurst");
    await rateLimiter.limit(ctx, "signUpDaily");
    return await ctx.db.insert("users", { createdAt: Date.now() });
  },
});
// #endregion

export const me = query({
  args: {},
  returns: v.union(
    v.object({ id: v.id("users"), createdAt: v.number() }),
    v.null(),
  ),
  handler: async (ctx) => {
    const id = await getAuthUserId(ctx);
    if (id === null) return null;
    const user = await ctx.db.get("users", id);
    return user && { id: user._id, createdAt: user.createdAt };
  },
});

/** Whether a `users` row exists: the guard's check from an action. */
export const exists = internalQuery({
  args: { id: v.id("users") },
  returns: v.boolean(),
  handler: async (ctx, { id }) => (await ctx.db.get("users", id)) !== null,
});
