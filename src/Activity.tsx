import { useQuery_experimental as useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { clock, Refusal, refusalOf } from "./refusal";
import { formatBytes } from "./samples";

/** The app's own `onUploaded` and `onDeleted` rows, newest first. */
export function Activity() {
  const rows = useQuery({ query: api.activity.mine, args: {} });
  if (rows.status === "pending") return <p className="muted">Loading…</p>;
  if (rows.status === "error") {
    return <Refusal refusal={refusalOf(rows.error)} />;
  }
  if (rows.data.length === 0) {
    return <p className="muted">No events yet.</p>;
  }
  return (
    <div className="table-wrap">
      <table className="audit">
        <thead>
          <tr>
            <th scope="col">At</th>
            <th scope="col">Event</th>
            <th scope="col">Object</th>
            <th scope="col">Store</th>
            <th scope="col">Size</th>
          </tr>
        </thead>
        <tbody>
          {rows.data.map((r) => (
            <tr key={r.id}>
              <td>
                <time dateTime={new Date(r.at).toISOString()}>
                  {clock(r.at)}
                </time>
              </td>
              <td>
                <span className={`event event-${r.kind}`}>{r.kind}</span>
              </td>
              <td>
                <code className="token">{r.objectId}</code>
              </td>
              <td>
                <code>{r.store}</code>
              </td>
              <td>{r.size === undefined ? "" : formatBytes(r.size)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
