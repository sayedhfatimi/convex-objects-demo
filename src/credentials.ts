const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
const BASE64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** `length` characters from `alphabet` (32 or 64 long, so every byte maps without bias). */
function randomString(alphabet: string, length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

/**
 * A fresh username and password for one sign-up. Neither is kept anywhere:
 * the session in local storage is the only way back, and the username is
 * never shown.
 */
export function newCredentials(): { username: string; password: string } {
  return {
    username: `p-${randomString(BASE32, 16)}`,
    password: randomString(BASE64URL, 32),
  };
}
