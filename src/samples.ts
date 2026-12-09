/**
 * Files made in the browser, so nobody needs to upload their own. The two
 * dishonest samples carry what the page declares for them: each fails exactly
 * one of the component's checks once the bytes are stored.
 */

/** What an upload tells the server about its file, true or not. */
export type Declared = { contentType: string; size: number };

/** A file and what the page declares it to be. */
export type Sample = { file: File; declared: Declared };

/** 2 MB, the "2 MB" of the component's units (decimal). */
export const OVERSIZED_BYTES = 2_000_000;

/** What the oversized sample claims: a 1,000-byte text file. */
export const OVERSIZED_CLAIM = 1_000;

const stamp = (at: Date) =>
  at.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

const fileStamp = (at: Date) => stamp(at).replaceAll(":", "-");

/** A short text file with the time in it. */
export function makeText(at = new Date()): File {
  return new File(
    [`A text file made in the browser at ${stamp(at)}.\n`],
    `note-${fileStamp(at)}.txt`,
    { type: "text/plain" },
  );
}

/** A small PNG drawn on a canvas with the time. Needs a browser. */
export async function makePng(at = new Date()): Promise<File> {
  const width = 320;
  const height = 160;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("This browser can't draw on a canvas.");
  const hue = (at.getSeconds() * 6) % 360;
  g.fillStyle = `hsl(${hue} 45% 88%)`;
  g.fillRect(0, 0, width, height);
  g.fillStyle = `hsl(${hue} 50% 35%)`;
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.arc(40 + i * 48, 120, 10 + ((i * 7 + at.getSeconds()) % 14), 0, 7);
    g.fill();
  }
  g.fillStyle = "hsl(145 54% 9%)";
  g.font = "600 22px system-ui, sans-serif";
  g.fillText("Made in the browser", 20, 44);
  g.font = "18px ui-monospace, monospace";
  g.fillText(stamp(at), 20, 74);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("This browser couldn't make the PNG.");
  return new File([blob], `drawing-${fileStamp(at)}.png`, {
    type: "image/png",
  });
}

/** 2 MB of text, declared as a 1,000-byte text file: over the 1 MB limit. */
export function oversized(): Sample {
  const line = "This line repeats until the file is 2 MB.\n";
  const text = line
    .repeat(Math.ceil(OVERSIZED_BYTES / line.length))
    .slice(0, OVERSIZED_BYTES);
  const file = new File([text], "oversized.txt", { type: "text/plain" });
  return {
    file,
    declared: { contentType: "text/plain", size: OVERSIZED_CLAIM },
  };
}

/** A small text file, declared as a PNG: the stored type gives it away. */
export function mislabelled(): Sample {
  const file = new File(
    ["Plain text, whatever the upload said it was.\n"],
    "mislabelled.png",
    { type: "text/plain" },
  );
  return { file, declared: { contentType: "image/png", size: file.size } };
}

/** A size as the component counts it: decimal units. */
export function formatBytes(n: number): string {
  if (n < 1_000) return `${n} bytes`;
  if (n < 1_000_000) return `${(n / 1_000).toFixed(1)} KB`;
  return `${(n / 1_000_000).toFixed(2)} MB`;
}
