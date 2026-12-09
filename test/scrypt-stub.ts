// Test-only stand-in for `password-hash-wasm/scrypt` (see argon2id-stub.ts).
// The demo has no Convex Auth v1 hashes, so nothing legitimately verifies.
export async function verifyPassword(): Promise<boolean> {
  return false;
}
