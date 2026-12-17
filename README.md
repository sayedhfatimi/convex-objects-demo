# convex-objects demo

A live demo of [`@sayedhfatimi/convex-objects`](https://www.npmjs.com/package/@sayedhfatimi/convex-objects), a Convex component for object storage across S3-compatible stores and Convex's own file storage. This demo runs on Convex storage only: no bucket, no keys, no CORS.

Try it at [demo.convex-objects.dev](https://demo.convex-objects.dev). The component's docs are at [convex-objects.dev](https://convex-objects.dev), and its source is on [GitHub](https://github.com/sayedhfatimi/convex-objects).

## What the demo shows

One signed-in visitor works with their own objects. Every panel sits beside an excerpt of the demo's own source.

- **Uploads with the React hook.** Pick a file, or make a PNG or a text file in the browser, and choose an expiry of 2, 5 or 10 minutes. `useUpload` shows progress and state, and can abort. The server side is two mutations: `createUpload`, then `completeUpload`.
- **Your objects, live.** Each object moves from `pending` to `ready`, or to `failed` with the component's own reason, and shows its store, size, type, file name and a countdown to its expiry. Per object: **Download** (a link that opens on `*.convex.cloud` in a new tab), **Replace** (the id stays, and `onUploaded` fires with `replaced: true`), **Move** and **Delete**. Deleted objects stay listed as tombstones for an hour. A quota line shows what each store counts. **Write a note on the server** has an action `put` a small fixed text object in one step.
- **Verification.** Two dishonest uploads go through the same hook and mutations as an honest one: "Declare 1 KB, send 2 MB" and "Declare a PNG, send text". Each ends `failed` with the component's reason, and its bytes are deleted. An upload URL can't enforce size or type, so the component checks the stored file before the object becomes `ready`.
- **Move keeps the id.** Moving an object from store `scratch` to store `shelf` starts a job. A live line shows its progress, then the same row, with the same id and the same expiry, names the new store. Both stores are Convex storage here; with an R2 or S3 store the call is the same.
- **No silent flattening.** Asking for a link that expires in 5 minutes, or a download named `report.txt`, shows the `CAPABILITY` error the component throws: Convex storage can do neither, and the component says so rather than handing back a plain link.
- **Activity.** A live list of the visitor's `onUploaded` and `onDeleted` events, written by the app's own hook mutations, including the deletes that expiry causes.

The page also lists what a demo on Convex storage alone cannot show (S3-compatible stores and everything that comes with them, URL transfers, tenants) and why, with links to the docs.

## Sign-in

Sign-in is Convex Auth 2.1.0 with username and password, the only built-in method that needs no outside service. "Start a demo session" generates a random username and password in the browser, signs up, and keeps neither: the session in local storage is the only way back. The app exports no password sign-in and no password change, so there is no password to guess. A session lasts at most 24 hours.

Every public function takes the owner from the sign-in, never from its arguments. A link is issued only to the object's owner, and nothing a visitor uploads is shown to anyone else.

The demo needs no secrets and no environment variables. Convex Auth 2.x signs its tokens with the deployment's own key, and Convex stores need no credentials.

## Limits, expiry and retention

The demo is open to strangers, so it bounds what they can store, for how long, and how fast.

- **Stores.** Two Convex-storage stores, `scratch` and `shelf`, with the same settings: at most 1 MB per object; PNG, JPEG, WebP, GIF and plain text only (no SVG, HTML or PDF); a quota of 5 objects and 3 MB per person in each store, counting pending uploads. Verification fails a stored file over 1 MB, or one whose type differs from the declared one, and deletes its bytes.
- **Expiry.** Every upload expires 2, 5 or 10 minutes after it starts, as the visitor chooses, and the component deletes its file then; its link answers 404 from that moment. The stores' `expireAfter: "10m"` is a backstop and ends the server-written notes. Replace keeps the object's expiry, and so does a move. A pending upload that is never completed is dropped after 10 minutes. A deleted object's tombstone is kept for an hour.
- **Rate limits.** Sign-ups: one every 3 seconds in bursts of 10, and 1,000 a day. Writes: 20 a minute per person, in bursts of 10. Upload links (start, replace and the note): 40 a day per person, and 2,000 a day in all. Bytes: 500,000,000 a day in all; a link is refused when its declared size doesn't fit, and the `onUploaded` hook charges the size actually stored. Moves: 20 a day per person, and 500 a day in all; a move stores nothing new and is charged no bytes, so what moves stream is bounded at 1 MB each. Daily windows reset at 00:00 UTC. A refused call spends no shared budget, except the server note: its upload links and `writes` token are taken before the write and stay spent if the write is refused.
- **People and their data are deleted 24 hours after sign-up.** A cron that runs every 5 minutes erases each person older than that: their objects, activity and move rows, Convex Auth sessions, username, per-person limit state and user row. When nobody is due, it purges activity rows 24 hours after they were written. Add up to 5 minutes of cron lag.
- No cookies, no analytics, no web fonts and no third-party requests. The page talks only to the Convex deployment, and never shows an upload inline.

## Staying out of the free-hosting business

Convex storage serving URLs don't expire: anyone holding one can fetch the file until it is deleted. So the guarantee is in each object's lifetime and size, not in its link: at most 1 MB, raster images or plain text, for at most 10 minutes, a few at a time, for the person who uploaded it.

An upload that is POSTed but never completed leaves a file no row names. The component's orphan sweep checks every file in its Convex storage once it is past any possible claim (the longest pending window, 10 minutes, plus the longest upload window, 15 minutes, plus an hour's margin) and deletes it unless an object holds it. Until then (about 85 minutes) such a file takes storage but can't be fetched: a Convex serving URL needs a separate token that only `getUrl` issues, and `/api/storage/<storageId>` answers 400 (checked on a local backend).

What remains:

1. **Oversized bytes still travel.** A visitor can declare 1 KB and POST far more. Verification deletes it, and an abandoned file goes with the orphan sweep, but the bandwidth and the brief storage are spent. The daily limits count upload links and declared bytes, not the bytes actually sent.
2. **A link can be passed around until its object expires.** One MB for at most 10 minutes on a random `*.convex.cloud` URL is a poor host.
3. **Convex Auth leaves a little residue.** 2.1.0 has no API to delete the password component's row for a person (their user id and password hash) or the core's `createdUserIds` row, so each sign-up leaves those two small rows. The password was generated in the browser and never kept, and no password sign-in is exported. The username, sessions and the demo's own rows are deleted. The daily sign-up limit bounds it.
4. **Sign-ups are anonymous.** Anyone can call the sign-up function directly, and Convex functions see no IP, so the only brakes are the global limits. An abuser can use up a daily budget and turn everyone else away until 00:00 UTC. No proof of work or challenge is built.

## Run it yourself

You need [Bun](https://bun.sh). No account, key or environment variable is needed: the backend runs locally.

```sh
bun install
bun run dev:backend
```

`bun run dev:backend` starts a local Convex backend (`CONVEX_AGENT_MODE=anonymous bunx --bun convex dev`) and writes `.env.local` with `VITE_CONVEX_URL` for the page. In a second terminal start the page:

```sh
bun run dev
```

`bun run check` runs Biome, the type checks for the app, `convex/` and `scripts/`, and the tests. With the local backend running, `bun run smoke` signs up and drives an upload, a link, a replace, a move and a server-written note end to end, which the unit tests can't (they can't serve Convex storage URLs).

## The component

The demo installs the component from npm, [`@sayedhfatimi/convex-objects`](https://www.npmjs.com/package/@sayedhfatimi/convex-objects) (`^0.1.1`).

## Deploy

The site is a static Vite build served by a Cloudflare Worker (`convex-objects-demo`, assets only: `wrangler.jsonc`), and Convex deploys with it. `.github/workflows/deploy.yml` runs `bunx convex deploy --cmd 'bun run build' --cmd-url-env-var-name VITE_CONVEX_URL`, so each deploy ships the backend first and builds the page against it, then `bunx wrangler deploy` uploads `dist/`.

**Merging to `main` deploys to production at once (once `AUTO_DEPLOY` is on):** the Convex functions go to the production deployment and the page goes live, public from that build. Every limit, expiry and the retention cron ship with the merge.

- **Trigger:** a push to `main` deploys only when the repository variable `AUTO_DEPLOY` is `true`; otherwise the run deploys nothing and says so in a warning. Running the workflow by hand from `main` always deploys.
- **Secrets:** `CONVEX_DEPLOY_KEY` (a production deploy key from the Convex dashboard) and `CLOUDFLARE_API_TOKEN` are secrets of the GitHub environment `cloudflare-production`, which admits only `main`. `CLOUDFLARE_ACCOUNT_ID` is a repository variable.
- **Preview:** `.github/workflows/preview.yml` (run by hand from `main`) builds against the production Convex URL (the repository variable `CONVEX_URL`) and uploads a version to `https://preview-convex-objects-demo.sayedhfatimi.workers.dev/` without touching the live demo. It talks to production Convex, so sign-ups and uploads there are real.

`public/_headers` sets the security headers, and the build copies it into `dist/` (`src/headers.test.ts` checks them): `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and a Content Security Policy whose `connect-src` allows only the page itself and `https://*.convex.cloud` and `wss://*.convex.cloud`, which covers the upload POST to the deployment's upload URL.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
