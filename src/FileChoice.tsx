import { useId, useState } from "react";
import { Refusal, type RefusalInfo } from "./refusal";
import { makePng, makeText } from "./samples";

/** The types both stores accept (`accept` in `convex/objects.ts`). */
export const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,text/plain";

/** Pick a file, or make one in the browser, and hand it on. */
export function FileChoice({
  onFile,
  disabled,
  pickLabel = "Pick a file",
}: {
  onFile: (file: File) => void;
  disabled: boolean;
  pickLabel?: string;
}) {
  const id = useId();
  const [problem, setProblem] = useState<RefusalInfo | null>(null);

  const png = async () => {
    setProblem(null);
    try {
      onFile(await makePng());
    } catch (error) {
      setProblem({
        message:
          error instanceof Error ? error.message : "Couldn't make the PNG.",
      });
    }
  };

  return (
    <>
      <div className="actions">
        <button type="button" disabled={disabled} onClick={png}>
          Make a PNG
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onFile(makeText())}
        >
          Make a text file
        </button>
        <label className="file-pick" htmlFor={id}>
          {pickLabel}
        </label>
        <input
          id={id}
          type="file"
          accept={ACCEPT}
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) onFile(file);
          }}
        />
      </div>
      <Refusal refusal={problem} />
    </>
  );
}
