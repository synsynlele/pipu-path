"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { generateStudentPeerCode } from "@/modules/builder-feed/student-peer-actions";

export function PeerCode() {
  const [state, submit, pending] = useActionState(generateStudentPeerCode, {
    code: null,
    error: false,
  });
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <p className="text-muted text-sm">
        Give a one-use code to a builder you know. The code expires in 30
        minutes and lets them invite only your account. It is not a video link.
      </p>
      <form action={submit}>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Making code…" : "Make a sharing code"}
        </Button>
      </form>
      {state.code ? (
        <div className="space-y-2">
          <p
            className="rounded-lg border p-2 text-sm break-all"
            aria-label="Your one-use code"
          >
            {state.code}
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              if (state.code)
                void navigator.clipboard?.writeText(state.code).then(
                  () => setCopied(state.code),
                  () => setCopied(null),
                );
            }}
          >
            {copied === state.code ? "Copied" : "Copy code"}
          </Button>
        </div>
      ) : null}
      {state.error ? (
        <p role="status" className="text-sm">
          Couldn’t make a new code. Check that sharing is available on your
          account or try again tomorrow.
        </p>
      ) : null}
    </div>
  );
}
