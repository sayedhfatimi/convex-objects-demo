/// <reference types="vite/client" />
import { describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import { signedIn, throttle } from "./guard";
import { setup, signUp } from "./test.setup";

describe("sign-up", () => {
  test("sign-up creates a user", async () => {
    const t = setup();
    const { id, as } = await signUp(t);
    const me = await as.query(api.users.me, {});
    expect(me?.id).toBe(id);
    expect(typeof me?.createdAt).toBe("number");
    const rows = await t.run((ctx) => ctx.db.query("users").collect());
    expect(rows).toHaveLength(1);
  });

  test("me is null when signed out", async () => {
    const t = setup();
    expect(await t.query(api.users.me, {})).toBeNull();
  });

  test("sign-up is refused past signUpBurst and creates nothing", async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      for (let i = 0; i < 10; i++) await signUp(t);
      const username = "p-refusedburstaccount";
      await expect(
        t.mutation(api.auth.signUpWithUsernamePassword, {
          username,
          password: "a-long-enough-password-0123456789",
        }),
      ).rejects.toMatchObject({ data: { code: "BUSY" } });
      const rows = await t.run((ctx) => ctx.db.query("users").collect());
      expect(rows).toHaveLength(10);
      const stored = await t.run((ctx) =>
        ctx.runQuery(components.authUsername.public.getUserIdByUsername, {
          username,
        }),
      );
      expect(stored).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a refused sign-up rolls back and spends no daily budget", async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      for (let i = 0; i < 10; i++) await signUp(t);
      const daily = () =>
        t.run((ctx) =>
          ctx.runQuery(components.rateLimiter.lib.getValue, {
            name: "signUpDaily",
            config: {
              kind: "fixed window",
              rate: 1000,
              period: 86_400_000,
              start: 0,
            },
          }),
        );
      const before = await daily();
      for (let i = 0; i < 3; i++) {
        await expect(
          t.mutation(api.auth.signUpWithUsernamePassword, {
            username: `p-refused${i}`,
            password: "a-long-enough-password-0123456789",
          }),
        ).rejects.toMatchObject({ data: { code: "BUSY" } });
      }
      expect((await daily()).value).toBe(before.value);
    } finally {
      vi.useRealTimers();
    }
  });

  test("only sign-up is exported", async () => {
    const modules = import.meta.glob("./auth.ts");
    const loaded = (await modules["./auth.ts"]?.()) as Record<string, unknown>;
    expect(Object.keys(loaded).sort()).toEqual(
      [
        "isAuthenticated",
        "refreshSession",
        "signOut",
        "signUpWithUsernamePassword",
      ].sort(),
    );
  });
});

describe("the caller guard", () => {
  test("signedIn returns the users id, not the session", async () => {
    const t = setup();
    const { id, as } = await signUp(t);
    expect(await as.run((ctx) => signedIn(ctx))).toBe(id);
  });

  test("signedIn refuses without a session", async () => {
    const t = setup();
    await expect(t.run((ctx) => signedIn(ctx))).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });

  test("signedIn refuses after sign-out", async () => {
    const t = setup();
    const { as, tokens } = await signUp(t);
    await as.mutation(api.auth.signOut, { refreshToken: tokens.refreshToken });
    await expect(as.run((ctx) => signedIn(ctx))).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });

  test("signedIn refuses once the users row is gone", async () => {
    const t = setup();
    const { id, as } = await signUp(t);
    await t.run((ctx) => ctx.db.delete(id));
    await expect(as.run((ctx) => signedIn(ctx))).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
  });

  test("signedIn works in an action, reading the row by query", async () => {
    const t = setup();
    const { id, as } = await signUp(t);
    // An action's ctx has no `db`: only `auth` and the run functions.
    const asAction = (ctx: { auth: unknown; runQuery: unknown }) =>
      ({ auth: ctx.auth, runQuery: ctx.runQuery }) as unknown as ActionCtx;
    expect(await as.run((ctx) => signedIn(asAction(ctx)))).toBe(id);
    await t.run((ctx) => ctx.db.delete(id));
    await expect(
      as.run((ctx) => signedIn(asAction(ctx))),
    ).rejects.toMatchObject({ data: { code: "UNAUTHENTICATED" } });
  });

  test("throttle refuses past the person's writes bucket, per person", async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      const a = await signUp(t);
      const b = await signUp(t);
      for (let i = 0; i < 10; i++) {
        await t.run((ctx) => throttle(ctx, a.id));
      }
      await expect(t.run((ctx) => throttle(ctx, a.id))).rejects.toMatchObject({
        data: { code: "TOO_FAST" },
      });
      await t.run((ctx) => throttle(ctx, b.id));
    } finally {
      vi.useRealTimers();
    }
  });
});
