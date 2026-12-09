import {
  credentialsArgs,
  type DeletedEvent,
  Objects,
  type StoreInput,
  type UploadedEvent,
} from "@sayedhfatimi/convex-objects";
import type { FunctionReference } from "convex/server";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalQuery } from "./_generated/server";

// The hooks' generated types carry a plain string id, not the branded ObjectId.
const uploadedHook = internal.hooks.uploaded as unknown as FunctionReference<
  "mutation",
  "internal",
  UploadedEvent,
  null
>;
const deletedHook = internal.hooks.deleted as unknown as FunctionReference<
  "mutation",
  "internal",
  DeletedEvent,
  null
>;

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
  onUploaded: uploadedHook,
  onDeleted: deletedHook,
});
// #endregion

export const credentials = internalQuery({
  args: credentialsArgs,
  returns: v.null(),
  handler: async () => null,
});
