"use client";

import { useActionState, useState } from "react";
import { startBuilderStarter } from "../application/finance-starter";
import {
  practiceStarters,
  type PracticeStarterId,
} from "../domain/builder-starters";

export function BuilderStarterExperience({
  kind,
}: {
  kind: PracticeStarterId;
}) {
  const starter = practiceStarters[kind];
  const [selected, select] = useState<string | null>(null);
  const [state, start, pending] = useActionState(
    startBuilderStarter.bind(null, kind),
    { message: "" },
  );
  const result = starter.practice.choices.find(
    (choice) => choice.id === selected,
  );
  return (
    <div className="space-y-5 pb-8">
      <section
        className="build-card space-y-3"
        aria-labelledby="starter-practice"
      >
        <p className="text-xs font-bold text-[#5b3dd4]">
          OPTIONAL TWO-MINUTE PRACTICE
        </p>
        <h2 id="starter-practice" className="text-lg font-bold">
          What would you try?
        </h2>
        <p className="text-sm leading-6">{starter.practice.situation}</p>
        <div
          className="grid gap-2 sm:grid-cols-2"
          role="group"
          aria-label="Try a choice"
        >
          {starter.practice.choices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              aria-pressed={selected === choice.id}
              className="min-h-12 rounded-xl border border-[#6f62b0] px-4 py-3 text-left text-sm font-bold text-[#342472] aria-pressed:bg-[#e9e4ff]"
              onClick={() => select(choice.id)}
            >
              {choice.title}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          {result ? (
            <div className="rounded-xl bg-[#f4f0ff] p-4 text-sm leading-6 text-[#342472]">
              <p className="font-bold">{result.result}</p>
              <p>{result.tradeOff}</p>
            </div>
          ) : null}
        </div>
        <p className="text-xs">
          Try either choice, or skip straight to the real challenge. Practice
          isn’t saved.
        </p>
      </section>
      <section className="build-card space-y-3" aria-labelledby="starter-real">
        <p className="text-xs font-bold text-[#5b3dd4]">
          TRY IT IN REAL LIFE · ABOUT 15 MINUTES
        </p>
        <h2 id="starter-real" className="text-lg font-bold">
          {starter.challenge.title}
        </h2>
        <p className="text-sm leading-6">{starter.realPrompt}</p>
        <p className="text-xs">
          A short private note is enough. No money, uploads or names needed.
        </p>
        <form action={start}>
          <button
            disabled={pending}
            className="build-primary w-full"
            type="submit"
          >
            {pending
              ? "Getting your challenge ready…"
              : "Try this real challenge →"}
          </button>
        </form>
        {state.message ? (
          <p role="alert" className="text-sm">
            {state.message}
          </p>
        ) : null}
      </section>
    </div>
  );
}
