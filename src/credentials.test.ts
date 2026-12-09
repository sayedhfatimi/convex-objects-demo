import { describe, expect, test } from "vitest";
import { newCredentials } from "./credentials";

describe("newCredentials", () => {
  test("a username is p- and 16 base32 characters; a password is 32 characters", () => {
    const { username, password } = newCredentials();
    expect(username).toMatch(/^p-[a-z2-7]{16}$/);
    expect(password).toHaveLength(32);
    expect(password).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });

  test("never the same twice", () => {
    const usernames = new Set<string>();
    const passwords = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const { username, password } = newCredentials();
      usernames.add(username);
      passwords.add(password);
    }
    expect(usernames.size).toBe(200);
    expect(passwords.size).toBe(200);
  });

  test("the username and password are unrelated", () => {
    const { username, password } = newCredentials();
    expect(password).not.toContain(username.slice(2));
  });
});
