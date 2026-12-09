// A hand-run smoke test on the local backend (`bun run dev:backend` first):
// the flows convex-test can't run, end to end over HTTP, as the page runs
// them. Exits non-zero on any mismatch. Not part of `check` or CI.
//
//   bun run smoke
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";

function convexUrl(): string {
  if (process.env.VITE_CONVEX_URL) return process.env.VITE_CONVEX_URL;
  const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
  const url = /^VITE_CONVEX_URL=(.+)$/m.exec(env)?.[1]?.trim();
  if (!url) throw new Error("no VITE_CONVEX_URL in .env.local");
  return url;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
function check(what: string, ok: boolean, detail?: unknown): void {
  if (!ok) failures += 1;
  const extra = detail === undefined ? "" : ` ${JSON.stringify(detail)}`;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${ok ? "" : extra}`);
}

function random(n: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(
    bytes,
    (b) => "abcdefghijklmnopqrstuvwxyz234567"[b % 32],
  ).join("");
}

// A real PNG, so the stored type's essence is image/png.
function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function png(w: number, h: number): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour
  const row = 1 + w * 3;
  const raw = new Uint8Array(h * row);
  for (let i = 0; i < raw.length; i++) {
    raw[i] = i % row === 0 ? 0 : (i * 31) & 0xff;
  }
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const same = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** POSTs bytes to a Convex upload URL, as the page's hook does. */
async function post(
  target: { kind: string; url?: string },
  bytes: Uint8Array,
  type: string,
): Promise<string> {
  if (target.kind !== "convex" || !target.url) {
    throw new Error(`expected a convex target, got ${JSON.stringify(target)}`);
  }
  const res = await fetch(target.url, {
    method: "POST",
    headers: { "content-type": type },
    body: new Blob([bytes as Uint8Array<ArrayBuffer>], { type }),
  });
  if (!res.ok) throw new Error(`upload POST: ${res.status}`);
  return ((await res.json()) as { storageId: string }).storageId;
}

async function download(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

const client = new ConvexHttpClient(convexUrl());

type Row = Awaited<
  ReturnType<typeof client.query<typeof api.files.mine>>
>["objects"][number];

/** Polls `files.mine` until the object's row passes `ok`. */
async function until(
  id: string,
  ok: (row: Row) => boolean,
  ms = 60_000,
): Promise<Row> {
  const end = Date.now() + ms;
  for (;;) {
    const row = (await client.query(api.files.mine, {})).objects.find(
      (o) => o.id === id,
    );
    if (row && ok(row)) return row;
    if (Date.now() > end) {
      throw new Error(`timed out waiting on ${id}: ${JSON.stringify(row)}`);
    }
    await sleep(500);
  }
}

async function main(): Promise<void> {
  // Sign up with throwaway credentials nobody keeps, as the page does.
  const signedUp = await client.mutation(api.auth.signUpWithUsernamePassword, {
    username: `smoke-${random(12)}`,
    password: random(32),
  });
  if (signedUp.status !== "complete") {
    throw new Error(`sign-up: ${JSON.stringify(signedUp)}`);
  }
  client.setAuth(signedUp.tokens.accessToken);
  const me = await client.query(api.users.me, {});
  check("sign-up gives a signed-in person", me?.id === signedUp.tokens.userId);

  // Upload a PNG: start, POST to the upload URL, finish.
  const image = png(40, 40);
  const started = await client.mutation(api.uploads.start, {
    store: "scratch",
    contentType: "image/png",
    size: image.length,
    name: "smoke.png",
    expiry: 10,
  });
  const id = started.id;
  const storageId = await post(started.target, image, "image/png");
  await client.mutation(api.uploads.finish, { id, storageId });
  const ready = await until(id, (r) => r.status !== "pending");
  check("the PNG becomes ready", ready.status === "ready", ready);
  check(
    "it is in scratch with its size and type",
    ready.store === "scratch" &&
      ready.size === image.length &&
      ready.contentType === "image/png",
    ready,
  );
  const expiresAt = ready.expiresAt;
  check(
    "it expires at most 10 minutes out",
    expiresAt !== undefined && expiresAt <= ready.createdAt + 10 * 60_000,
    { expiresAt, createdAt: ready.createdAt },
  );
  const link = await client.query(api.files.link, { id, at: Date.now() });
  check("files.link gives a link", typeof link === "string", link);
  if (link) {
    check("the link serves the PNG's bytes", same(await download(link), image));
  }

  // Replace it with a text file: the id and expiry stay.
  const body = new TextEncoder().encode(
    `replaced at ${new Date().toISOString()}`,
  );
  const replacing = await client.mutation(api.uploads.replace, {
    id,
    contentType: "text/plain",
    size: body.length,
  });
  check("replace keeps the id", replacing.id === id, replacing.id);
  const replacedId = await post(replacing.target, body, "text/plain");
  await client.mutation(api.uploads.finish, { id, storageId: replacedId });
  const replaced = await until(
    id,
    (r) => r.status !== "replacing" && r.contentType === "text/plain",
  );
  check(
    "the replacement is ready as text/plain",
    replaced.status === "ready" && replaced.size === body.length,
    replaced,
  );
  check("replace keeps expiresAt", replaced.expiresAt === expiresAt, {
    before: expiresAt,
    after: replaced.expiresAt,
  });
  const replacedLink = await client.query(api.files.link, {
    id,
    at: Date.now(),
  });
  if (replacedLink) {
    check(
      "the link serves the new bytes",
      same(await download(replacedLink), body),
    );
  } else {
    check("files.link gives a link after replace", false, replacedLink);
  }

  // Move it to the other store: same id, same expiry, new store.
  const jobId = await client.mutation(api.files.move, { id });
  let job = await client.query(api.files.job, { jobId });
  const end = Date.now() + 60_000;
  while (job?.status === "running" && Date.now() < end) {
    await sleep(500);
    job = await client.query(api.files.job, { jobId });
  }
  check("the move job is done", job?.status === "done", job);
  const moved = await until(id, (r) => r.store === "shelf", 10_000).catch(
    () => null,
  );
  check("the same id is now in shelf", moved?.store === "shelf", moved);
  check("move keeps expiresAt", moved?.expiresAt === expiresAt, {
    before: expiresAt,
    after: moved?.expiresAt,
  });
  const movedLink = await client.query(api.files.link, { id, at: Date.now() });
  if (movedLink) {
    check(
      "the moved object serves the same bytes",
      same(await download(movedLink), body),
    );
  } else {
    check("files.link gives a link after the move", false, movedLink);
  }

  // A note written on the server, then deleted.
  const noteId = await client.action(api.files.note, { note: 0 });
  const note = await until(noteId, () => true);
  check(
    "the note is ready in scratch",
    note.status === "ready" && note.store === "scratch",
    note,
  );
  await client.mutation(api.files.remove, { id: noteId });
  const gone = await until(noteId, (r) => r.status === "deleted").catch(
    () => null,
  );
  check("the deleted note is a tombstone", gone?.status === "deleted", gone);

  // The hooks' record of it all (the delete's row may still be on its way).
  await sleep(1000);
  const activity = await client.query(api.activity.mine, {});
  console.log("\nactivity.mine, newest first:");
  for (const a of activity) {
    console.log(
      `  ${new Date(a.at).toISOString()}  ${a.kind.padEnd(8)} ${a.store.padEnd(7)} ${a.objectId}${a.size === undefined ? "" : `  ${a.size} B`}`,
    );
  }
  const kinds = activity.map((a) => `${a.kind}:${a.objectId}`);
  check(
    "activity has the upload, the replace and the note's upload and delete",
    kinds.includes(`uploaded:${id}`) &&
      kinds.includes(`replaced:${id}`) &&
      kinds.includes(`uploaded:${noteId}`) &&
      kinds.includes(`deleted:${noteId}`),
    kinds,
  );
}

try {
  await main();
} catch (e) {
  failures += 1;
  console.log(`FAIL  ${e instanceof Error ? e.message : String(e)}`);
}
console.log(
  failures === 0 ? "\nsmoke: all passed" : `\nsmoke: ${failures} failed`,
);
process.exit(failures === 0 ? 0 : 1);
