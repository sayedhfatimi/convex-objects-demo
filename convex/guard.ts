import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "./_generated/server";
import { refuse, SIGN_IN, TOO_FAST } from "./errors";
import { rateLimiter } from "./limits";

// #region signed-in
/**
 * The signed-in person's `users` id, from `ctx.auth` only (never from
 * arguments). Works in queries, mutations and actions.
 */
export async function signedIn(
  ctx: QueryCtx | ActionCtx,
): Promise<Id<"users">> {
  // Convex Auth types the ctx as a query's; an action's `runQuery` takes the
  // same call.
  const id = await getAuthUserId(ctx as QueryCtx);
  const known =
    id !== null &&
    ("db" in ctx
      ? (await ctx.db.get("users", id)) !== null
      : await ctx.runQuery(internal.users.exists, { id }));
  if (!known) refuse("UNAUTHENTICATED", SIGN_IN);
  return id;
}
// #endregion

/** Take one `writes` token for the person; refuse when they are out. */
export async function throttle(
  ctx: MutationCtx | ActionCtx,
  person: Id<"users">,
): Promise<void> {
  const { ok } = await rateLimiter.limit(ctx, "writes", { key: person });
  if (!ok) refuse("TOO_FAST", TOO_FAST);
}
