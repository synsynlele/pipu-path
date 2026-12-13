"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { prepareStudentSharingLink } from "./actions";

export function StudentAccessForm() {
  const [state, action, pending] = useActionState(prepareStudentSharingLink, {
    message: "",
    code: "",
  });
  return (
    <form action={action} className="space-y-3" aria-busy={pending}>
      <Button type="submit" disabled={pending}>
        {pending ? "Checking…" : "Get my guardian code"}
      </Button>
      {state.message && <p role="status">{state.message}</p>}
      {state.code && (
        <p>
          Show this code privately to your parent or legal guardian:{" "}
          <output className="block font-mono text-xl font-bold tracking-wide">
            {state.code}
          </output>
        </p>
      )}
      <p>
        On their own account, they should open{" "}
        <Link href="/guardian" className="underline">
          Guardian approval
        </Link>
        , then find <strong>Builder Feed project permission</strong>.
      </p>
    </form>
  );
}
