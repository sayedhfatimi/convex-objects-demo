import { useTimeBucket, useUpload } from "@sayedhfatimi/convex-objects/react";
import {
  useAction,
  useMutation,
  useQuery_experimental as useQuery,
} from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "../convex/_generated/api";
import { NOTES } from "../convex/constants";
import { Countdown } from "./Countdown";
import { FileChoice } from "./FileChoice";
import {
  clock,
  Refusal,
  type RefusalInfo,
  refusalOf,
  uploadRefusalOf,
  useRun,
} from "./refusal";
import { formatBytes } from "./samples";
import { UploadStatus } from "./UploadStatus";

export type Mine = FunctionReturnType<typeof api.files.mine>;
export type Row = Mine["objects"][number];

/** The statuses that count toward the quota and can still change. */
export const LIVE = new Set<Row["status"]>(["pending", "ready", "replacing"]);
const LINKABLE = new Set<Row["status"]>(["ready", "replacing"]);

/** The caller's objects, live: the one subscription every panel reads. */
export function useMine() {
  return useQuery({ query: api.files.mine, args: {} });
}

/**
 * A download link for one ready object, from a subscribed query. `at` ticks
 * every five minutes so a long-open page never holds a stale link. It opens
 * on the deployment's own host in a new tab; this page never shows an upload
 * inline.
 */
function Download({ id }: { id: string }) {
  const at = useTimeBucket();
  const link = useQuery({ query: api.files.link, args: { id, at } });
  if (link.status === "pending") return <span className="muted">link…</span>;
  if (link.status === "error") {
    return <Refusal refusal={refusalOf(link.error)} />;
  }
  if (!link.data) return <span className="muted">no link</span>;
  return (
    <a
      className="button-link"
      href={link.data}
      target="_blank"
      rel="noopener noreferrer"
    >
      Download
    </a>
  );
}

/** Replace the bytes of one object: the id stays, and so does its expiry. */
function Replace({ id, onDone }: { id: string; onDone: () => void }) {
  const replace = useMutation(api.uploads.replace);
  const finish = useMutation(api.uploads.finish);
  const [refusal, setRefusal] = useState<RefusalInfo | null>(null);
  const { upload, progress, state, abort } = useUpload({
    create: (file) => replace({ id, contentType: file.type, size: file.size }),
    complete: ({ id, storageId }) => finish({ id, storageId: storageId ?? "" }),
  });
  const busy = state === "uploading" || state === "completing";

  const send = async (file: File) => {
    setRefusal(null);
    try {
      await upload(file);
      onDone();
    } catch (error) {
      setRefusal(uploadRefusalOf(error));
    }
  };

  return (
    <div className="replace">
      <FileChoice onFile={send} disabled={busy} pickLabel="Pick a new file" />
      <UploadStatus state={state} progress={progress} onAbort={abort} />
      <Refusal refusal={refusal} />
    </div>
  );
}

const statusClass = (status: Row["status"]) => `status status-${status}`;

function ObjectRow({
  row,
  onMove,
}: {
  row: Row;
  onMove: (row: Row) => Promise<void>;
}) {
  const remove = useMutation(api.files.remove);
  const { pending, refusal, run } = useRun();
  const [replacing, setReplacing] = useState(false);
  const live = LIVE.has(row.status);

  return (
    <li className={live ? undefined : "closed"}>
      <div className="object-head">
        <span className={statusClass(row.status)}>{row.status}</span>
        <span className="object-name">{row.name ?? "(no name)"}</span>
        {row.expiresAt !== undefined && live && (
          <span className="small muted">
            deleted in <Countdown to={row.expiresAt} />
          </span>
        )}
        {row.deletedAt !== undefined && (
          <span className="small muted">
            deleted at {clock(row.deletedAt)}, listed for an hour
          </span>
        )}
      </div>
      <dl className="facts small">
        <dt>id</dt>
        <dd>
          <code className="token">{row.id}</code>
        </dd>
        <dt>store</dt>
        <dd>
          <code>{row.store}</code>
        </dd>
        <dt>size, type</dt>
        <dd>
          {row.size === undefined ? "?" : formatBytes(row.size)},{" "}
          <code>{row.contentType ?? "?"}</code>
        </dd>
        {row.failure && (
          <>
            <dt>failure</dt>
            <dd className="failure">{row.failure}</dd>
          </>
        )}
      </dl>
      {live && (
        <div className="actions">
          {LINKABLE.has(row.status) && <Download id={row.id} />}
          {row.status === "ready" && (
            <>
              <button
                type="button"
                className="secondary"
                aria-expanded={replacing}
                onClick={() => setReplacing((open) => !open)}
              >
                Replace
              </button>
              <button
                type="button"
                className="secondary"
                disabled={pending}
                onClick={() => run(() => onMove(row))}
              >
                Move to {row.store === "scratch" ? "shelf" : "scratch"}
              </button>
            </>
          )}
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() => run(() => remove({ id: row.id }))}
          >
            Delete
          </button>
        </div>
      )}
      {replacing && live && (
        <Replace id={row.id} onDone={() => setReplacing(false)} />
      )}
      <Refusal refusal={refusal} />
    </li>
  );
}

function Quota({ mine }: { mine: Mine }) {
  return (
    <p className="quota small">
      {(["scratch", "shelf"] as const).map((store) => (
        <span key={store}>
          <code>{store}</code>: {mine.usage[store].count} of 5 objects,{" "}
          {formatBytes(mine.usage[store].bytes)} of 3 MB
        </span>
      ))}
    </p>
  );
}

/** Write a fixed text object from the server: no browser upload at all. */
function Note() {
  const note = useAction(api.files.note);
  const { pending, refusal, run } = useRun();
  return (
    <>
      <div className="actions">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(() => note({ note: Math.floor(Math.random() * NOTES.length) }))
          }
        >
          {pending ? "Writing…" : "Write a note on the server"}
        </button>
      </div>
      <Refusal refusal={refusal} />
    </>
  );
}

/** The register: every object of the caller's, as it changes. */
export function Objects({ onMove }: { onMove: (row: Row) => Promise<void> }) {
  const mine = useMine();
  return (
    <>
      <Note />
      {mine.status === "pending" && <p className="muted">Loading…</p>}
      {mine.status === "error" && <Refusal refusal={refusalOf(mine.error)} />}
      {mine.status === "success" && (
        <>
          <Quota mine={mine.data} />
          {mine.data.objects.length === 0 ? (
            <p className="muted">Nothing yet: upload or write a note.</p>
          ) : (
            <ul className="rows objects">
              {mine.data.objects.map((row) => (
                <ObjectRow key={row.id} row={row} onMove={onMove} />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
