import { RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

// #region limits
export const rateLimiter = new RateLimiter(components.rateLimiter, {
  // Global: sign-ups.
  signUpBurst: {
    kind: "token bucket",
    rate: 1,
    period: 3 * SECOND,
    capacity: 10,
  },
  signUpDaily: { kind: "fixed window", rate: 1000, period: DAY, start: 0 },
  // Per person: every public mutation and action except sign-up.
  writes: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 10 },
  // Per person, then global: each upload link (start, replace, note).
  uploadsPerPerson: { kind: "fixed window", rate: 40, period: DAY, start: 0 },
  uploadsDaily: { kind: "fixed window", rate: 2000, period: DAY, start: 0 },
  // Global: bytes stored. A link checks its declared size against it; the
  // onUploaded hook charges the real size, into debt if need be.
  bytesDaily: {
    kind: "fixed window",
    rate: 500_000_000,
    period: DAY,
    start: 0,
  },
  // Per person, then global: a move streams the bytes through an action.
  movesPerPerson: { kind: "fixed window", rate: 20, period: DAY, start: 0 },
  movesDaily: { kind: "fixed window", rate: 500, period: DAY, start: 0 },
});
// #endregion
