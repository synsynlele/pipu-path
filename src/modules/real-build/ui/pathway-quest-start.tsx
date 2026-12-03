"use client";

import { useActionState } from "react";
import { startBuilderStarter } from "../application/finance-starter";

export function PathwayQuestStart({
  id,
  title,
}: {
  id: string;
  title: string;
}) {
  const [state, start, pending] = useActionState(
    startBuilderStarter.bind(null, id),
    { message: "" },
  );
  return (
    <form action={start} className="mt-3">
      <button
        disabled={pending}
        aria-label={`Start Quest: ${title}`}
        className="build-primary w-full"
        type="submit"
      >
        {pending ? "Opening…" : "Start this Quest →"}
      </button>
      {state.message ? (
        <p role="alert" className="mt-2 text-sm">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
