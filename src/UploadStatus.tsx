import type { UploadState } from "@sayedhfatimi/convex-objects/react";

const SAYS: Record<UploadState, string> = {
  idle: "idle",
  uploading: "uploading",
  completing: "completing",
  done: "done",
  error: "error",
};

/** The hook's `state` and `progress`, and Abort while bytes are moving. */
export function UploadStatus({
  state,
  progress,
  onAbort,
}: {
  state: UploadState;
  progress: number;
  onAbort: () => void;
}) {
  const busy = state === "uploading" || state === "completing";
  return (
    <div className="upload-status">
      <progress max={100} value={Math.round(progress)} aria-label="Progress">
        {Math.round(progress)}%
      </progress>
      <span className="small">
        <code>state</code>: <strong>{SAYS[state]}</strong> ·{" "}
        {Math.round(progress)}%
      </span>
      <button
        type="button"
        className="secondary"
        disabled={!busy}
        onClick={onAbort}
      >
        Abort
      </button>
    </div>
  );
}
