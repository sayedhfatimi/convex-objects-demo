import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "password-hash-wasm/scrypt": fileURLToPath(
        new URL("./test/scrypt-stub.ts", import.meta.url),
      ),
      // The real WASM modules can't load under convex-test.
      "password-hash-wasm/argon2id": fileURLToPath(
        new URL("./test/argon2id-stub.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "edge-runtime",
    passWithNoTests: true,
    // Settling the component's Workpools takes a second or more per upload.
    testTimeout: 30_000,
    env: { CONVEX_CLOUD_URL: "https://demo.test" },
    server: {
      deps: {
        inline: [
          "convex-test",
          "@sayedhfatimi/convex-objects",
          "@convex-dev/workpool",
          "@convex-dev/auth",
          "@convex-dev/rate-limiter",
        ],
      },
    },
    typecheck: { tsconfig: "./tsconfig.json" },
  },
});
