import { useSignUpWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth } from "convex/react";
import { useState } from "react";
import { api } from "../convex/_generated/api";
import { newCredentials } from "./credentials";
import { Refusal, type RefusalInfo, refusalOf } from "./refusal";

/** "Start a demo session": a fresh throwaway account; nothing to remember. */
export function SignIn() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { signUp, pending } = useSignUpWithUsernamePassword(api.auth);
  const { signOut } = useAuthActions();
  const [refusal, setRefusal] = useState<RefusalInfo | null>(null);
  const [leaving, setLeaving] = useState(false);

  const start = async () => {
    setRefusal(null);
    // Made here, sent once, kept nowhere.
    const result = await signUp(newCredentials());
    if (result.status === "error") {
      const { userError } = result;
      setRefusal(
        userError.error === "OTHER_ERROR"
          ? refusalOf(userError.cause)
          : {
              code: userError.error,
              message: "The sign-up didn't go through. Try again.",
            },
      );
    }
  };

  const leave = async () => {
    setLeaving(true);
    try {
      await signOut();
    } finally {
      setLeaving(false);
    }
  };

  if (isLoading) return <p className="muted">Checking your session…</p>;

  if (!isAuthenticated) {
    return (
      <>
        <button type="button" disabled={pending} onClick={start}>
          {pending ? "Starting…" : "Start a demo session"}
        </button>
        <Refusal refusal={refusal} />
      </>
    );
  }

  return (
    <>
      <p>
        You&apos;re signed in to a throwaway session. Everything below is yours
        alone.
      </p>
      <button
        type="button"
        className="secondary"
        disabled={leaving}
        onClick={leave}
      >
        Sign out
      </button>
      <p className="muted small">
        Signing out leaves this session behind for good: there is no password to
        sign back in with.
      </p>
    </>
  );
}
