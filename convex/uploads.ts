import { vUploadTarget } from "@sayedhfatimi/convex-objects";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { type MutationCtx, mutation } from "./_generated/server";
import { EXPIRY_CHOICES, MAX_NAME, MAX_TYPE } from "./constants";
import { BAD_TYPE, DAILY_LIMIT, refuse, YOUR_DAILY_LIMIT } from "./errors";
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
 * Refuses a declared size the day's bytes can't hold, then spends one upload
 * link. The bytes themselves are spent by the `onUploaded` hook, at the size
 * actually stored. Called once the component has accepted the upload, so
 * `size` is a whole number within `maxSize`.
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
}

/** Refuses a content type too long to store (its parameters are kept). */
function checkType(contentType: string): void {
  if (contentType.length > MAX_TYPE) refuse("TYPE_REFUSED", BAD_TYPE);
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
    checkType(contentType);
    await checkUploads(ctx, person);
    // The component checks the type, the size and the person's quota.
    const { id, target } = await objects.createUpload(ctx, {
      store,
      owner: person,
      contentType,
      size,
      // The listing shows a pending object's declared size from here.
      metadata: {
        // By code point, so an emoji is never cut in half. MAX_NAME code
        // points fit in 2 × MAX_NAME UTF-16 units, so the name is bounded
        // first and a long one is never split whole.
        name: Array.from(name.slice(0, MAX_NAME * 2))
          .slice(0, MAX_NAME)
          .join(""),
        declaredSize: size,
      },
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
    checkType(contentType);
    const info = await owns(ctx, person, id);
    await checkUploads(ctx, person);
    // The component keeps the old expiry on replace; passing it as well is
    // defence in depth, so a replacement never extends the object's life.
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
