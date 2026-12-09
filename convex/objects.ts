import {
  credentialsArgs,
  Objects,
  type StoreInput,
} from "@sayedhfatimi/convex-objects";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalQuery } from "./_generated/server";

// #region stores
const shared = {
  provider: "convex",
  maxSize: "1 MB",
  accept: ["image/png", "image/jpeg", "image/webp", "image/gif", "text/plain"],
  quota: { perOwner: { bytes: "3 MB", count: 5 } },
  expireAfter: "10m",
  pendingTtl: "10m",
  tombstoneRetention: "1h",
} satisfies StoreInput;

export const objects = new Objects(components.objects, {
  credentials: internal.objects.credentials, // Convex stores need none: it returns null
  stores: { scratch: shared, shelf: shared },
  onUploaded: internal.hooks.uploaded,
  onDeleted: internal.hooks.deleted,
});
// #endregion

export const credentials = internalQuery({
  args: credentialsArgs,
  returns: v.null(),
  handler: async () => null,
});
