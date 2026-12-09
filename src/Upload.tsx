import { useUpload } from "@sayedhfatimi/convex-objects/react";
import { useMutation } from "convex/react";
import { useId, useState } from "react";
import { api } from "../convex/_generated/api";
import { EXPIRY_CHOICES } from "../convex/constants";
import { FileChoice } from "./FileChoice";
import { Refusal, type RefusalInfo, uploadRefusalOf } from "./refusal";
import { UploadStatus } from "./UploadStatus";

type Expiry = (typeof EXPIRY_CHOICES)[number];

/** An honest upload through the package's React hook. */
export function Upload() {
  const start = useMutation(api.uploads.start);
  const finish = useMutation(api.uploads.finish);
  const [expiry, setExpiry] = useState<Expiry>(EXPIRY_CHOICES[0]);
  const [refusal, setRefusal] = useState<RefusalInfo | null>(null);
  const ids = useId();

  // #region use-upload
  // `create` and `complete` are the app's own mutations: they decide who
  // may upload what. The hook sends the bytes and reports progress.
  const { upload, progress, state, abort } = useUpload({
    create: (file) =>
      start({
        store: "scratch",
        contentType: file.type,
        size: file.size,
        name: file.name,
        expiry,
      }),
    complete: ({ id, storageId }) => finish({ id, storageId: storageId ?? "" }),
  });
  // #endregion

  const send = async (file: File) => {
    setRefusal(null);
    try {
      await upload(file);
    } catch (error) {
      setRefusal(uploadRefusalOf(error));
    }
  };

  const busy = state === "uploading" || state === "completing";

  return (
    <>
      <div className="form">
        <label htmlFor={`${ids}-expiry`}>Delete it after</label>
        <select
          id={`${ids}-expiry`}
          value={expiry}
          onChange={(e) => setExpiry(Number(e.target.value) as Expiry)}
        >
          {EXPIRY_CHOICES.map((m) => (
            <option key={m} value={m}>
              {m} minutes
            </option>
          ))}
        </select>
      </div>
      <FileChoice onFile={send} disabled={busy} />
      <UploadStatus state={state} progress={progress} onAbort={abort} />
      <Refusal refusal={refusal} />
      <p className="muted small">
        Raster images and plain text, up to 1 MB. It lands in store{" "}
        <code>scratch</code> and shows in <a href="#objects">Your objects</a> as
        it is verified.
      </p>
    </>
  );
}
