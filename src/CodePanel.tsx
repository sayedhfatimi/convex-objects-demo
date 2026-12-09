import { excerpt } from "./excerpt";
import type { Region } from "./regions";

/** One excerpt of a real source file, under its file name. */
export function CodePanel({ file, source, region }: Region) {
  return (
    <figure className="code">
      <figcaption>
        <code>{file}</code>
      </figcaption>
      <pre>
        <code>{excerpt(source, region)}</code>
      </pre>
    </figure>
  );
}
