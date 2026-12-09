import { vUploadTarget } from "@sayedhfatimi/convex-objects";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { type MutationCtx, mutation } from "./_generated/server";
import { EXPIRY_CHOICES, MAX_NAME } from "./constants";
import { DAILY_LIMIT, refuse, YOUR_DAILY_LIMIT } from "./errors";
import { owns, signedIn, throttle } from "./guard";
import { rateLimiter } from "./limits";
import { objects } from "./objects";

const vStore = v.union(v.literal("scratch"), v.literal("shelf"));
const vExpiry = v.union(...EXPIRY_CHOICES.map((m) => v.literal(m)));
const vStarted = v.object({ id: v.string(), target: vUploadTarget });

/**
 * Refuses, spending nothing, when the person or the demo has no upload link
 * left today. Every refusal throws and rolls the mutation back anyway; the
 * checks come first so the order reads as it runs.
 */
export async function checkUploads(
  ctx: MutationCtx,
  person: Id<"users">,
): Promise<void> {
  const mine = await rateLimiter.check(ctx, "uploadsPerPerson", {
    key: person,
  });
  if (!mine.ok) refuse("YOUR_DAILY_LIMIT", YOUR_DAILY_LIMIT);
  const daily = await rateLimiter.check(ctx, "uploadsDaily");
  if (!daily.ok) refuse("DAILY_LIMIT", DAILY_LIMIT);
}

/**
 * Spends one upload link and its declared bytes. Called once the component
 * has accepted the upload, so `size` is a whole number within `maxSize`.
 */
export async function spendUploads(
  ctx: MutationCtx,
  person: Id<"users">,
  size: number,
): Promise<void> {
  const bytes = await rateLimiter.check(ctx, "bytesDaily", { count: size });
  if (!bytes.ok) refuse("DAILY_LIMIT", DAILY_LIMIT);
  await rateLimiter.limit(ctx, "uploadsPerPerson", { key: person });
  await rateLimiter.limit(ctx, "uploadsDaily");
  await rateLimiter.limit(ctx, "bytesDaily", { count: size });
}

// #region start
export const start = mutation({
  args: {
    store: vStore,
    contentType: v.string(),
    size: v.number(),
    name: v.string(),
    expiry: vExpiry,
  },
  returns: vStarted,
  handler: async (ctx, { store, contentType, size, name, expiry }) => {
    const person = await signedIn(ctx);
    await throttle(ctx, person);
    await checkUploads(ctx, person);
    // The component checks the type, the size and the person's quota.
    const { id, target } = await objects.createUpload(ctx, {
      store,
      owner: person,
      contentType,
      size,
      // The listing shows a pending object's declared size from here.
      metadata: { name: name.slice(0, MAX_NAME), declaredSize: size },
      expiresAt: Date.now() + expiry * 60_000,
    });
    await spendUploads(ctx, person, size);
    return { id, target };
  },
});
// #endregion

// #region finish
export const finish = mutation({
  args: { id: v.string(), storageId: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, storageId }) => {
    const person = await signedIn(ctx);
    await throttle(ctx, person);
    const info = await owns(ctx, person, id);
    // The component verifies the stored file, then marks it ready or failed.
    await objects.completeUpload(ctx, { id: info.id, storageId });
    return null;
  },
});
// #endregion

// #region replace
export const replace = mutation({
  args: { id: v.string(), contentType: v.string(), size: v.number() },
  returns: vStarted,
  handler: async (ctx, { id, contentType, size }) => {
    const person = await signedIn(ctx);
    await throttle(ctx, person);
    const info = await owns(ctx, person, id);
    await checkUploads(ctx, person);
    // The object's own expiry, so a replacement never extends its life.
    const started = await objects.replace(ctx, info.id, {
      contentType,
      size,
      expiresAt: info.expiresAt,
    });
    await spendUploads(ctx, person, size);
    return { id: started.id, target: started.target };
  },
});
// #endregion
