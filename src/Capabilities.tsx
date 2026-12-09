import { useConvex } from "convex/react";
import { useState } from "react";
import { api } from "../convex/_generated/api";
import { useMine } from "./Objects";
import { Refusal, type RefusalInfo, refusalOf } from "./refusal";

type Ask = "expiring" | "filename";

const ASKS: { ask: Ask; label: string }[] = [
  { ask: "expiring", label: "A link that expires in 5 minutes" },
  { ask: "filename", label: "A download named report.txt" },
];

type Answer = { refusal: RefusalInfo } | { link: string | null };

/**
 * Asks for what Convex storage can't do. The query throws the component's
 * `CAPABILITY`, so it is called on click and caught (a throwing `useQuery`
 * would break the render).
 */
export function Capabilities() {
  const convex = useConvex();
  const mine = useMine();
  const [answers, setAnswers] = useState<Partial<Record<Ask, Answer>>>({});
  const [busy, setBusy] = useState<Ask | null>(null);

  const ready =
    mine.status === "success"
      ? mine.data.objects.find((o) => o.status === "ready")
      : undefined;

  const ask = async (what: Ask) => {
    if (!ready) return;
    setBusy(what);
    try {
      const link = await convex.query(api.files.linkWith, {
        id: ready.id,
        ask: what,
      });
      setAnswers((a) => ({ ...a, [what]: { link } }));
    } catch (error) {
      setAnswers((a) => ({ ...a, [what]: { refusal: refusalOf(error) } }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {ready ? (
        <p className="small muted">
          Asking for your newest ready object,{" "}
          <code>{ready.name ?? ready.id}</code>.
        </p>
      ) : (
        <p className="small muted">
          Upload something first: these ask for a link to one of your ready
          objects.
        </p>
      )}
      {ASKS.map(({ ask: what, label }) => {
        const answer = answers[what];
        return (
          <div key={what} className="ask">
            <button
              type="button"
              disabled={!ready || busy !== null}
              onClick={() => ask(what)}
            >
              {label}
            </button>
            {answer && "refusal" in answer && (
              <Refusal refusal={answer.refusal} />
            )}
            {answer && "link" in answer && (
              <p className="small">
                The store gave a link; this store can do it after all.
              </p>
            )}
          </div>
        );
      })}
    </>
  );
}
