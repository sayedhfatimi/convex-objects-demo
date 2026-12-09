import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({ createdAt: v.number() }).index("by_createdAt", [
    "createdAt",
  ]),
});
