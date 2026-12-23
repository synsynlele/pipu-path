"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  createBuilderProjectAction,
  type ProjectFormState,
} from "../application/project-actions";
import type { EligibleProjectSource } from "../infrastructure/project-dal";

const initial: ProjectFormState = { status: "idle" };
const stages = [
  {
    title: "Make a useful first version",
    outcome:
      "Understand the real need, agree a safe approach and create the smallest useful version.",
    signal: "Describe what you actually made and the need it addresses.",
  },
  {
    title: "Test and improve it",
    outcome:
      "Try your solution in a real routine with willing familiar people; use the result to make one clear improvement.",
    signal:
      "Record the trial, feedback and what you changed, without sharing anyone's personal details.",
  },
  {
    title: "Put it to use",
    outcome:
      "Deliver the improved solution for real use and check whether it helps without your reminders.",
    signal:
      "Record the observed outcome, honest limitations and a practical next action.",
  },
];
const textClass =
  "border-border bg-background mt-2 min-h-20 w-full rounded-xl border p-3 text-sm";
export function RealQuestProjectForm({
  source,
  today,
  maximumDate,
  suggestedDate,
}: {
  source: EligibleProjectSource;
  today: string;
  maximumDate: string;
  suggestedDate: string;
}) {
  const [state, action, pending] = useActionState(
    createBuilderProjectAction,
    initial,
  );
  return (
    <form action={action} className="space-y-5" aria-busy={pending}>
      <input type="hidden" name="sourceQuestId" value={`real:${source.id}`} />
      <div className="rounded-xl border border-[#dbe5f6] p-4">
        <h2 className="text-lg font-bold">Build on your Quest</h2>
        <Link
          href={`/real-quests/${source.id}#evidence-heading`}
          className="mt-2 inline-flex min-h-11 items-center font-semibold"
        >
          {source.title} →
        </Link>
        <p className="text-muted text-sm">
          Your original attempt stays private. This is a new project, not a
          claim that you have already completed it.
        </p>
      </div>
      <label className="block font-semibold">
        Name your project
        <input
          name="title"
          required
          minLength={3}
          maxLength={100}
          defaultValue={source.title}
          className={textClass}
        />
      </label>
      <label className="block font-semibold">
        What real problem will you solve?
        <textarea
          name="problemStatement"
          required
          minLength={20}
          maxLength={800}
          defaultValue={source.realWorldOutcome}
          className={textClass}
        />
      </label>
      <label className="block font-semibold">
        Who could benefit? Describe a familiar group, not people’s names.
        <textarea
          name="peopleServed"
          required
          minLength={10}
          maxLength={400}
          className={textClass}
        />
      </label>
      <label className="block font-semibold">
        What useful change should they experience?
        <textarea
          name="desiredOutcome"
          required
          minLength={20}
          maxLength={800}
          className={textClass}
        />
      </label>
      <label className="block font-semibold">
        What is the smallest version you can build safely?
        <textarea
          name="smallestUsefulVersion"
          required
          minLength={20}
          maxLength={800}
          className={textClass}
        />
      </label>
      <label className="block font-semibold">
        How will you know it is helping?
        <textarea
          name="successSignal"
          required
          minLength={10}
          maxLength={500}
          className={textClass}
        />
      </label>
      <label className="block font-semibold">
        When will you check your progress?
        <input
          type="date"
          name="targetDate"
          min={today}
          max={maximumDate}
          defaultValue={suggestedDate}
          required
          className={textClass}
        />
      </label>
      <section aria-label="Your three practical milestones">
        <h2 className="font-bold">Your three steps</h2>
        <ol className="mt-3 space-y-3">
          {stages.map((stage, index) => (
            <li
              key={stage.title}
              className="rounded-xl border border-[#dbe5f6] p-3"
            >
              <p className="font-semibold">
                {index + 1}. {stage.title}
              </p>
              <p className="mt-1 text-sm">{stage.outcome}</p>
              <input
                type="hidden"
                name={`milestone${index + 1}Title`}
                value={stage.title}
              />
              <input
                type="hidden"
                name={`milestone${index + 1}Outcome`}
                value={stage.outcome}
              />
              <input
                type="hidden"
                name={`milestone${index + 1}Signal`}
                value={stage.signal}
              />
            </li>
          ))}
        </ol>
      </section>
      <p className="text-muted text-sm">
        Choose a safe, permissioned activity. Do not spend money, contact
        strangers or disclose names and private information to complete a
        project.
      </p>
      {state.status === "error" && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {state.message}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving your Project…" : "Start my project"}
      </Button>
    </form>
  );
}
