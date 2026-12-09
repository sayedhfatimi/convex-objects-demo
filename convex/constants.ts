/** The expiry choices an upload offers, in minutes after it starts. */
export const EXPIRY_CHOICES = [2, 5, 10] as const;

/** The fixed texts `files.note` writes on the server. */
export const NOTES = [
  "Written on the server by an action, registered in one step.",
  "This note was put by the server, not uploaded from a browser.",
  "A server-side write: no upload URL, no completeUpload.",
] as const;

/** The longest file name kept for an object, in characters (shown only to its owner). */
export const MAX_NAME = 80;

/** The longest content type taken; the component checks only its essence. */
export const MAX_TYPE = 100;
