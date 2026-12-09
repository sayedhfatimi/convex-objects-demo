// Test-only stand-in for `password-hash-wasm/argon2id`. convex-test runs
// mutations where the real WASM module can't load, and the demo tests don't
// exercise password strength. The hash is a salted SHA-256, not a real KDF.
async function digest(password: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomUUID();
  return `$argon2id$test$${salt}$${await digest(password, salt)}`;
}

export async function verifyPassword(
  password: string,
  phc: string,
): Promise<boolean> {
  const [, , , salt, hash] = phc.split("$");
  return salt !== undefined && hash === (await digest(password, salt));
}
