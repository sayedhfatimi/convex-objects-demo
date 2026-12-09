/// <reference types="vite/client" />

import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { register as registerRateLimiter } from "@convex-dev/rate-limiter/test";
import { register as registerObjects } from "@sayedhfatimi/convex-objects/test";
import { convexTest } from "convex-test";
import { vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

export const modules = import.meta.glob("./**/*.ts");

export function setup() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerUsername(t);
  registerPassword(t);
  registerObjects(t, "objects");
  registerRateLimiter(t);
  return t;
}

export type Demo = ReturnType<typeof setup>;

function randomString(n: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(
    bytes,
    (b) => "abcdefghijklmnopqrstuvwxyz234567"[b % 32],
  ).join("");
}

/** Sign up for real through Convex Auth; returns the user id and a caller. */
export async function signUp(t: Demo) {
  const result = await t.mutation(api.auth.signUpWithUsernamePassword, {
    username: `p-${randomString(16)}`,
    password: randomString(32),
  });
  if (result.status !== "complete") {
    throw new Error(`sign-up failed: ${JSON.stringify(result)}`);
  }
  const id = result.tokens.userId as Id<"users">;
  const as = t.withIdentity(sessionIdentity(result.tokens));
  return { id, as, tokens: result.tokens };
}

/**
 * Runs every scheduled function, the component's Workpools included
 * (verification, hooks, expiry). Needs `vi.useFakeTimers()`.
 */
export async function drain(t: Demo): Promise<void> {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

type InComponent = {
  runInComponent<T>(
    path: string,
    fn: (ctx: {
      storage: { store(blob: Blob): Promise<string> };
    }) => Promise<T>,
  ): Promise<T>;
};

/**
 * Writes bytes into the objects component's own file storage and returns the
 * storage id, standing in for the browser's POST to a Convex upload URL.
 * Call it after the upload is created: an older file is refused.
 */
export async function storeFile(
  t: Demo,
  bytes: BlobPart,
  type: string,
): Promise<string> {
  // convex-test types don't expose `runInComponent` (as the component's
  // own `verify.test.ts` does it).
  return await (t as unknown as InComponent).runInComponent("objects", (ctx) =>
    ctx.storage.store(new Blob([bytes], { type })),
  );
}
