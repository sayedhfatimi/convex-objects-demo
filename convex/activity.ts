import { v } from "convex/values";
import { query } from "./_generated/server";
import { signedIn } from "./guard";
import { vKind } from "./schema";

/** The caller's latest 30 hook events, newest first. */
export const mine = query({
  args: {},
  returns: v.array(
    v.object({
      id: v.id("activity"),
      objectId: v.string(),
      kind: vKind,
      store: v.string(),
      size: v.optional(v.number()),
      at: v.number(),
    }),
  ),
  handler: async (ctx) => {
    const person = await signedIn(ctx);
    const rows = await ctx.db
      .query("activity")
      .withIndex("by_owner", (q) => q.eq("owner", person))
      .order("desc")
      .take(30);
    return rows.map((r) => ({
      id: r._id,
      objectId: r.objectId,
      kind: r.kind,
      store: r.store,
      size: r.size,
      at: r.at,
    }));
  },
});
