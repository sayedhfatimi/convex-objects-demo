import { useQuery_experimental as useQuery } from "convex/react";
import { useId, useState } from "react";
import { api } from "../convex/_generated/api";
import { type Row, useMine } from "./Objects";
import { Refusal, refusalOf, useRun } from "./refusal";
import { formatBytes } from "./samples";

/** A move the page started: its job, and the object as it was. */
export type Started = { jobId: string; id: string; from: string };

const other = (store: string) => (store === "scratch" ? "shelf" : "scratch");

/** The job's status and progress, live, for the person who started it. */
function Job({ jobId }: { jobId: string }) {
  const job = useQuery({ query: api.files.job, args: { jobId } });
  if (job.status === "pending") return <p className="muted">Job…</p>;
  if (job.status === "error") return <Refusal refusal={refusalOf(job.error)} />;
  if (!job.data) return <p className="muted">No such job.</p>;
  const { status, progress, error } = job.data;
  return (
    <p className="small">
      Job <code className="token">{jobId}</code>:{" "}
      <span className={`status status-job-${status}`}>{status}</span>,{" "}
      {progress.objects} object{progress.objects === 1 ? "" : "s"},{" "}
      {formatBytes(progress.bytes)} moved
      {progress.failed > 0 && `, ${progress.failed} failed`}
      {error && <span className="failure"> {error}</span>}
    </p>
  );
}

/** Start a move here or from a row above, and watch the same id change store. */
export function Move({
  started,
  onMove,
}: {
  started: Started | null;
  onMove: (row: Row) => Promise<void>;
}) {
  const mine = useMine();
  const { pending, refusal, run } = useRun();
  const [chosen, setChosen] = useState("");
  const ids = useId();

  const rows = mine.status === "success" ? mine.data.objects : [];
  const ready = rows.filter((o) => o.status === "ready");
  const pick = ready.find((o) => o.id === chosen) ?? ready[0];
  const moved = started ? rows.find((o) => o.id === started.id) : undefined;

  return (
    <>
      <div className="form">
        <label htmlFor={`${ids}-object`}>Object</label>
        <select
          id={`${ids}-object`}
          value={pick?.id ?? ""}
          onChange={(e) => setChosen(e.target.value)}
        >
          {ready.length === 0 && <option value="">no ready object</option>}
          {ready.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name ?? o.id} ({o.store})
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={pending || !pick}
          onClick={() => pick && run(() => onMove(pick))}
        >
          {pick ? `Move to ${other(pick.store)}` : "Move"}
        </button>
      </div>
      <Refusal refusal={refusal} />
      {started && (
        <div className="moved">
          <Job jobId={started.jobId} />
          <dl className="facts small">
            <dt>id</dt>
            <dd>
              <code className="token">{started.id}</code>
            </dd>
            <dt>was in</dt>
            <dd>
              <code>{started.from}</code>
            </dd>
            <dt>now in</dt>
            <dd>
              {moved ? (
                <>
                  <code>{moved.store}</code>{" "}
                  <span className={`status status-${moved.status}`}>
                    {moved.status}
                  </span>
                  {moved.id === started.id && moved.store !== started.from && (
                    <span className="muted"> · same id, new store</span>
                  )}
                </>
              ) : (
                <span className="muted">gone from the list</span>
              )}
            </dd>
          </dl>
        </div>
      )}
    </>
  );
}
