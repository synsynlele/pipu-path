"use client";

import { useActionState, useState } from "react";
import { startFinanceStarter } from "../application/finance-starter";
import {
  clubBudget,
  clubBudgetLeft,
  clubPlans,
  financeStarter,
} from "../domain/finance-starter";

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

export function FinanceStarterExperience() {
  const [selected, select] = useState<(typeof clubPlans)[number]["id"] | null>(
    null,
  );
  const [state, start, pending] = useActionState(startFinanceStarter, {
    message: "",
  });
  const result = clubPlans.find((plan) => plan.id === selected);
  return (
    <div className="space-y-5 pb-8">
      <section className="build-card space-y-3" aria-labelledby="club-budget">
        <p className="text-xs font-bold text-[#5b3dd4]">
          OPTIONAL TWO-MINUTE PRACTICE
        </p>
        <h2 id="club-budget" className="text-lg font-bold">
          Your club hangout has {naira(clubBudget)} on paper
        </h2>
        <p className="text-sm leading-6">
          Everyone needs water. Would you rather have fresh craft materials or a
          new welcome sign? Try a plan, then tap the other to compare.
        </p>
        <div
          className="grid gap-2 sm:grid-cols-2"
          role="group"
          aria-label="Pick a pretend budget"
        >
          {clubPlans.map((plan) => (
            <button
              key={plan.id}
              type="button"
              aria-pressed={selected === plan.id}
              className="min-h-12 rounded-xl border border-[#6f62b0] px-4 py-3 text-left text-sm font-bold text-[#342472] aria-pressed:bg-[#e9e4ff]"
              onClick={() => select(plan.id)}
            >
              {plan.title}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          {result ? (
            <div className="rounded-xl bg-[#f4f0ff] p-4 text-sm leading-6 text-[#342472]">
              <p className="font-bold">{naira(clubBudgetLeft(result))} left</p>
              <p>
                {result.items
                  .map((item) => `${item.title}: ${naira(item.amount)}`)
                  .join(" + ")}
              </p>
              <p>{result.tradeOff}</p>
            </div>
          ) : null}
        </div>
        <p className="text-xs">
          Pretend prices only. Nothing is bought or saved in this practice.
        </p>
      </section>
      <section className="build-card space-y-3" aria-labelledby="try-it">
        <p className="text-xs font-bold text-[#5b3dd4]">
          TRY IT IN REAL LIFE · ABOUT 15 MINUTES
        </p>
        <h2 id="try-it" className="text-lg font-bold">
          {financeStarter.challenge.title}
        </h2>
        <p className="text-sm leading-6">
          Choose one small activity you already want to do. Make the best of
          what you have, test your plan and save a short private note. No
          spending, accounts or receipts needed.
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
