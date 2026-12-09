import { useConvexAuth, useMutation } from "convex/react";
import { type ReactNode, useCallback, useState } from "react";
import { api } from "../convex/_generated/api";
import { Activity } from "./Activity";
import { Capabilities } from "./Capabilities";
import { CodePanel } from "./CodePanel";
import { Move, type Started } from "./Move";
import { Objects, type Row } from "./Objects";
import { type Region, regionsNamed } from "./regions";
import { SignIn } from "./SignIn";
import { ThemeToggle } from "./ThemeToggle";
import { Upload } from "./Upload";
import { Verification } from "./Verification";

const NPM = "https://www.npmjs.com/package/@sayedhfatimi/convex-objects";
const COMPONENT_REPO = "https://github.com/sayedhfatimi/convex-objects";
const DOCS = "https://convex-objects.dev";
const DEMO_REPO = "https://github.com/sayedhfatimi/convex-objects-demo";

/** A section: the live panel beside the code that drives it. */
function Demo({
  id,
  title,
  intro,
  code,
  children,
  open = false,
}: {
  id: string;
  title: string;
  intro: ReactNode;
  code: Region[];
  children: ReactNode;
  /** Shown signed out too (the sign-in panel). */
  open?: boolean;
}) {
  return (
    <section className="demo" id={id} aria-labelledby={`${id}-title`}>
      <div className="live">
        <h2 id={`${id}-title`}>{title}</h2>
        <div className="intro">{intro}</div>
        <div className="panel">
          {open ? children : <SignedIn>{children}</SignedIn>}
        </div>
      </div>
      <div className="code-column">
        {code.map((entry) => (
          <CodePanel key={`${entry.file}#${entry.region}`} {...entry} />
        ))}
      </div>
    </section>
  );
}

/** The panel, once there is a session; until then, a pointer to start one. */
function SignedIn({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <p className="muted">…</p>;
  if (!isAuthenticated) {
    return (
      <p className="muted">
        <a href="#signin">Start a demo session</a> to try this.
      </p>
    );
  }
  return children;
}

export function App() {
  const move = useMutation(api.files.move);
  const [started, setStarted] = useState<Started | null>(null);
  const onMove = useCallback(
    async (row: Row) => {
      const jobId = await move({ id: row.id });
      setStarted({ jobId, id: row.id, from: row.store });
    },
    [move],
  );

  return (
    <>
      <header className="site">
        <ThemeToggle />
        <h1>
          <img
            className="on-light"
            src="/brand/convex-objects.svg"
            alt="convex-objects"
          />
          <img
            className="on-dark"
            src="/brand/convex-objects.on-dark.svg"
            alt="convex-objects"
          />
        </h1>
        <p className="lede">
          Object storage for Convex, across S3-compatible stores and
          Convex&apos;s own file storage: every object registered, verified on
          the server and given a stable id. This page runs on Convex storage.
        </p>
        <p>Everything below is live, beside the code that drives it.</p>
        <nav>
          <a href={NPM}>npm</a>
          <a href={COMPONENT_REPO}>Component on GitHub</a>
          <a href={DOCS}>Docs</a>
          <a href={DEMO_REPO}>This demo&apos;s source</a>
        </nav>
      </header>
      <main>
        <Demo
          id="signin"
          title="Sign in"
          intro={
            <p>
              One button makes a throwaway Convex Auth account, with a username
              and password made in your browser that nobody keeps. Everything
              you upload is visible only to you and deleted within 10 minutes;
              your session and everything else is deleted after 24 hours.
            </p>
          }
          code={regionsNamed("signup", "signed-in")}
          open
        >
          <SignIn />
        </Demo>
        <Demo
          id="upload"
          title="Upload with the React hook"
          intro={
            <p>
              <code>useUpload</code> calls the app&apos;s own mutations:{" "}
              <code>start</code> asks the component for an upload target,
              checking type, size and quota, and <code>finish</code> hands back
              the stored file to be verified. No file of your own needed: make
              one here.
            </p>
          }
          code={regionsNamed("use-upload", "start", "finish")}
        >
          <Upload />
        </Demo>
        <Demo
          id="objects"
          title="Your objects"
          intro={
            <p>
              The component&apos;s register, live: each object moves from{" "}
              <code>pending</code> to <code>ready</code>, or to{" "}
              <code>failed</code> with the component&apos;s own reason, and is
              deleted on its own at its expiry. Replace keeps the id; deleted
              objects stay listed as tombstones for an hour. Links open on the
              deployment&apos;s own host, in a new tab.
            </p>
          }
          code={regionsNamed("mine", "link", "replace", "remove", "note")}
        >
          <Objects onMove={onMove} />
        </Demo>
        <Demo
          id="verification"
          title="Verification"
          intro={
            <p>
              An upload URL can&apos;t enforce size or type, so the component
              checks the stored file before it becomes <code>ready</code>. Both
              of these go through the same hook and mutations as an honest
              upload, declaring one thing and sending another; each ends{" "}
              <code>failed</code> with its reason, and its bytes are deleted.
            </p>
          }
          code={regionsNamed("stores")}
        >
          <Verification />
        </Demo>
        <Demo
          id="move"
          title="Move keeps the id"
          intro={
            <p>
              Moving an object from store <code>scratch</code> to{" "}
              <code>shelf</code> starts a job; when it is done the same row,
              with the same id and expiry, names the new store. Both stores are
              Convex storage here; with an R2 or S3 store the call is the same,
              which is how an app changes provider without touching the ids it
              holds.
            </p>
          }
          code={regionsNamed("move")}
        >
          <Move started={started} onMove={onMove} />
        </Demo>
        <Demo
          id="capabilities"
          title="No silent flattening"
          intro={
            <p>
              Convex storage links don&apos;t expire and can&apos;t carry a
              download name. Ask for either and the component throws{" "}
              <code>CAPABILITY</code> rather than quietly handing back a plain
              link.
            </p>
          }
          code={regionsNamed("capabilities", "owns")}
        >
          <Capabilities />
        </Demo>
        <Demo
          id="activity"
          title="Activity"
          intro={
            <p>
              The app&apos;s own <code>onUploaded</code> and{" "}
              <code>onDeleted</code> hooks write these rows: uploads,
              replacements, deletes, and the deletes expiry causes.
            </p>
          }
          code={regionsNamed("hooks")}
        >
          <Activity />
        </Demo>
        <section className="limits" aria-labelledby="limits-title">
          <h2 id="limits-title">What this demo can&apos;t show, and why</h2>
          <ul>
            <li>
              <strong>S3-compatible stores</strong> (S3, R2, B2, MinIO and
              others): presigned PUT and GET with a signed{" "}
              <code>content-length</code> and <code>If-None-Match</code>,
              multipart uploads and their progress, listing, adoption and
              reconciliation, prefix delete, the bucket check, public URLs,
              expiring links and download file names, and server-side and
              cross-provider copies. This demo uses no bucket.
            </li>
            <li>
              <strong>URL transfers</strong> (<code>createFromUrl</code>,{" "}
              <code>copyToUrl</code>, <code>restoreFromUrl</code>): a public
              page that fetches its visitors&apos; URLs is an open proxy.
            </li>
            <li>
              <strong>Tenants</strong>: one visitor, one owner, no tenant.
            </li>
          </ul>
          <p>
            All of it is in the <a href={DOCS}>docs</a>.
          </p>
        </section>
      </main>
      <footer className="site">
        <p>
          No cookies, no analytics. Your sign-in stays in this browser&apos;s
          local storage. Uploads are deleted within 10 minutes; everything else
          24 hours after sign-up.
        </p>
        <a
          className="endorsement"
          href="https://valeon.blog/about/"
          aria-label="A Valeon project"
        >
          <img
            className="on-light"
            src="/brand/valeon-endorsement.svg"
            alt=""
          />
          <img
            className="on-dark"
            src="/brand/valeon-endorsement.on-dark.svg"
            alt=""
          />
        </a>
      </footer>
    </>
  );
}
