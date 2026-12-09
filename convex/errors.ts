import { ConvexError } from "convex/values";

export const BUSY = "The demo is busy, try again in a moment.";
export const DAILY_LIMIT =
  "The demo's daily limit is reached. Try again tomorrow.";
export const TOO_FAST = "Slow down a little, then try again.";
export const YOUR_DAILY_LIMIT = "You've used this session's uploads for today.";
export const YOUR_DAILY_MOVES = "You've used this session's moves for today.";
export const BAD_TYPE = "That file type isn't one this demo takes.";
export const NOT_YOURS = "That object isn't yours, or it's gone.";
export const SIGN_IN = "Sign in to use the demo.";

/** Refuse with a message production shows (it redacts plain `Error`s). */
export function refuse(code: string, message: string): never {
  throw new ConvexError({ code, message });
}
