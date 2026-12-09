import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** What an `activity` row records: one of the app's hook events. */
export const vKind = v.union(
  v.literal("uploaded"),
  v.literal("replaced"),
  v.literal("deleted"),
);

export default defineSchema({
  users: defineTable({ createdAt: v.number() }).index("by_createdAt", [
    "createdAt",
  ]),
  activity: defineTable({
    owner: v.id("users"),
    objectId: v.string(),
    kind: vKind,
    store: v.string(),
    size: v.optional(v.number()),
    at: v.number(),
  })
    .index("by_owner", ["owner", "at"])
    .index("by_at", ["at"]),
});
