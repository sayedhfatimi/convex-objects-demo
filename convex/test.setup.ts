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
 * Runs every scheduled function to the end, the component's Workpools
 * included: verification and hooks, but also every object's expiry and its
 * tombstone's purge, however far off. Needs `vi.useFakeTimers()`.
 */
export async function drain(t: Demo): Promise<void> {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

type ScheduledRow = { state: { kind: string }; scheduledTime: number };

type InComponent = {
  runInComponent<T>(
    path: string,
    fn: (ctx: {
      storage: { store(blob: Blob): Promise<string> };
      db: {
        system: {
          query(table: string): { collect(): Promise<ScheduledRow[]> };
          get(id: string): Promise<unknown>;
        };
      };
    }) => Promise<T>,
  ): Promise<T>;
};

/** The objects component, its three Workpools and their batch workers. */
const COMPONENTS = ["objects"].concat(
  ...["verify", "transfer", "callbacks"].map((pool) => [
    `objects/${pool}`,
    `objects/${pool}/batchWorker`,
  ]),
);

/**
 * Runs, in time order, the scheduled work due within `windowMs` (default
 * 30 s: verification, hooks and the pools' retries), moving the fake clock to
 * each in turn. Unlike `drain`, an object's expiry stays scheduled.
 */
export async function settle(t: Demo, windowMs = 30_000): Promise<void> {
  const until = Date.now() + windowMs;
  const inComponent = (t as unknown as InComponent).runInComponent.bind(t);
  for (let i = 0; i < 10_000; i++) {
    await t.finishInProgressScheduledFunctions();
    const lists = [
      (await t.run((ctx) =>
        ctx.db.system.query("_scheduled_functions").collect(),
      )) as unknown as ScheduledRow[],
    ];
    for (const path of COMPONENTS) {
      lists.push(
        await inComponent(path, (ctx) =>
          ctx.db.system.query("_scheduled_functions").collect(),
        ),
      );
    }
    const due = lists
      .flat()
      .filter((f) => f.state.kind === "pending")
      .map((f) => f.scheduledTime);
    const next = due.length ? Math.min(...due) : undefined;
    if (next === undefined || next > until) return;
    vi.advanceTimersByTime(Math.max(0, next - Date.now()));
  }
  throw new Error("settle: scheduled work never ran out");
}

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

/** Whether a file is still in the objects component's own file storage. */
export async function fileExists(t: Demo, storageId: string): Promise<boolean> {
  return await (t as unknown as InComponent).runInComponent(
    "objects",
    async (ctx) => (await ctx.db.system.get(storageId)) !== null,
  );
}
