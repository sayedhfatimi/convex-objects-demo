import { useUpload } from "@sayedhfatimi/convex-objects/react";
import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import { type Row, useMine } from "./Objects";
import { Refusal, type RefusalInfo, uploadRefusalOf } from "./refusal";
import {
  type Declared,
  formatBytes,
  mislabelled,
  oversized,
  type Sample,
} from "./samples";
import { UploadStatus } from "./UploadStatus";

/**
 * One dishonest upload: the same hook and mutations as an honest one, but
 * `create` declares what the sample claims, not what the file is.
 */
function Dishonest({
  label,
  make,
  objects,
}: {
  label: string;
  make: () => Sample;
  objects: Row[] | undefined;
}) {
  const start = useMutation(api.uploads.start);
  const finish = useMutation(api.uploads.finish);
  const [sample, setSample] = useState<Sample | null>(null);
  // What `create` declares for the file being sent: the lie.
  const claim = useRef<Declared | null>(null);
  const [id, setId] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<RefusalInfo | null>(null);
  const { upload, progress, state, abort } = useUpload({
    create: (file) =>
      start({
        store: "scratch",
        contentType: claim.current?.contentType ?? file.type,
        size: claim.current?.size ?? file.size,
        name: file.name,
        expiry: 2,
      }),
    complete: ({ id, storageId }) => finish({ id, storageId: storageId ?? "" }),
  });
  const busy = state === "uploading" || state === "completing";
  const row = id ? objects?.find((o) => o.id === id) : undefined;

  const send = async () => {
    const next = make();
    setSample(next);
    setRefusal(null);
    setId(null);
    claim.current = next.declared;
    try {
      setId(await upload(next.file));
    } catch (error) {
      setRefusal(uploadRefusalOf(error));
    }
  };

  return (
    <div className="dishonest">
      <button type="button" disabled={busy} onClick={send}>
        {label}
      </button>
      {sample && (
        <p className="small muted">
          Sent {formatBytes(sample.file.size)} of{" "}
          <code>{sample.file.type}</code>; declared{" "}
          {formatBytes(sample.declared.size)} of{" "}
          <code>{sample.declared.contentType}</code>.
        </p>
      )}
      <UploadStatus state={state} progress={progress} onAbort={abort} />
      <Refusal refusal={refusal} />
      {row && (
        <p className="small">
          <span className={`status status-${row.status}`}>{row.status}</span>{" "}
          {row.failure ? (
            <span className="failure">{row.failure}</span>
          ) : (
            <span className="muted">verifying…</span>
          )}
        </p>
      )}
    </div>
  );
}

/** Two uploads that lie, and the component catching both. */
export function Verification() {
  const mine = useMine();
  const objects = mine.status === "success" ? mine.data.objects : undefined;
  return (
    <div className="dishonest-pair">
      <Dishonest
        label="Declare 1 KB, send 2 MB"
        make={oversized}
        objects={objects}
      />
      <Dishonest
        label="Declare a PNG, send text"
        make={mislabelled}
        objects={objects}
      />
    </div>
  );
}
