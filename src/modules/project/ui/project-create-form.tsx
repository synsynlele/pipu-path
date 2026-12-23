"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import {
  createBuilderProjectAction,
  type ProjectFormState,
} from "../application/project-actions";
import type { EligibleProjectSource } from "../infrastructure/project-dal";

const initialState: ProjectFormState = { status: "idle" };
const inputClass =
  "border-border bg-background mt-2 min-h-11 w-full rounded-xl border px-3 text-sm";
const textareaClass =
  "border-border bg-background mt-2 min-h-28 w-full rounded-2xl border p-4 text-sm leading-6";

export function ProjectCreateForm({
  sources,
  today,
  maximumDate,
  selectedPathName,
  selectedSourceId,
}: {
  sources: EligibleProjectSource[];
  today: string;
  maximumDate: string;
  selectedPathName: string | null;
  selectedSourceId?: string;
}) {
  const [state, action, pending] = useActionState(
    createBuilderProjectAction,
    initialState,
  );
  const firstValueChallenge = Boolean(selectedPathName);

  return (
    <form action={action} aria-busy={pending} className="grid gap-8">
      {firstValueChallenge ? (
        <section className="border-gold/30 bg-gold/5 rounded-2xl border p-5 sm:p-6">
          <p className="text-gold text-xs font-semibold tracking-wide uppercase">
            Selected path
          </p>
          <h2 className="mt-2 text-xl font-semibold">{selectedPathName}</h2>
          <p className="text-muted mt-2 leading-7">
            This challenge is about creating value first. Identify a small real
            problem, help one reachable person or group, deliver the smallest
            useful solution and collect honest feedback. If payment happens, you
            may record it in your proof, but payment is not required to succeed.
          </p>
        </section>
      ) : null}

      <section className="border-border rounded-2xl border p-5 sm:p-6">
        <p className="text-gold text-xs font-semibold tracking-wide uppercase">
          Evidence foundation
        </p>
        <label
          htmlFor="sourceQuestId"
          className="mt-4 block text-sm font-semibold"
        >
          Recorded Quest evidence
        </label>
        <select
          id="sourceQuestId"
          name="sourceQuestId"
          required
          className={inputClass}
          defaultValue={
            sources.some(
              (source) =>
                (source.kind === "real" ? `real:${source.id}` : source.id) ===
                selectedSourceId,
            )
              ? selectedSourceId
              : sources[0]?.kind === "real"
                ? `real:${sources[0]?.id}`
                : sources[0]?.id
          }
        >
          {sources.map((source) => (
            <option
              key={source.id}
              value={source.kind === "real" ? `real:${source.id}` : source.id}
            >
              {source.title}
              {source.kind === "real" ? " · Recorded Real Quest" : ""}
            </option>
          ))}
        </select>
        <p className="text-muted mt-3 text-sm leading-6">
          PipuPath will preserve the link to this completed Quest, its private
          evidence and what you learned.
        </p>
      </section>

      <section className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="title" className="text-sm font-semibold">
            {firstValueChallenge ? "Challenge title" : "Project title"}
          </label>
          <input
            id="title"
            name="title"
            required
            minLength={3}
            maxLength={100}
            className={inputClass}
            placeholder={
              firstValueChallenge
                ? "A clear name for the small useful result you will test"
                : "A clear name for the useful thing you will build"
            }
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="problemStatement" className="text-sm font-semibold">
            What small real problem will you solve?
          </label>
          <textarea
            id="problemStatement"
            name="problemStatement"
            required
            minLength={20}
            maxLength={800}
            className={textareaClass}
            placeholder="Describe a specific situation you can realistically influence, not a broad global problem."
          />
        </div>
        <div>
          <label htmlFor="peopleServed" className="text-sm font-semibold">
            Who may need this solution?
          </label>
          <textarea
            id="peopleServed"
            name="peopleServed"
            required
            minLength={10}
            maxLength={400}
            className={textareaClass}
            placeholder="Describe a safely reachable person or group without private names."
          />
        </div>
        <div>
          <label htmlFor="desiredOutcome" className="text-sm font-semibold">
            What useful outcome should they receive?
          </label>
          <textarea
            id="desiredOutcome"
            name="desiredOutcome"
            required
            minLength={20}
            maxLength={800}
            className={textareaClass}
            placeholder="Describe what should become easier, better, clearer or more useful."
          />
        </div>
        <div>
          <label
            htmlFor="smallestUsefulVersion"
            className="text-sm font-semibold"
          >
            What is your smallest useful offer or solution?
          </label>
          <textarea
            id="smallestUsefulVersion"
            name="smallestUsefulVersion"
            required
            minLength={20}
            maxLength={800}
            className={textareaClass}
            placeholder="Choose the simplest version you can genuinely deliver and test."
          />
        </div>
        <div>
          <label htmlFor="successSignal" className="text-sm font-semibold">
            What evidence will show that somebody found it useful?
          </label>
          <textarea
            id="successSignal"
            name="successSignal"
            required
            minLength={10}
            maxLength={500}
            className={textareaClass}
            placeholder="Use feedback, behaviour, a completed result or another observable signal—not income alone."
          />
        </div>
        <div>
          <label htmlFor="targetDate" className="text-sm font-semibold">
            Target date
          </label>
          <input
            id="targetDate"
            name="targetDate"
            type="date"
            required
            min={today}
            max={maximumDate}
            defaultValue={today}
            className={inputClass}
          />
        </div>
      </section>

      <section>
        <div className="max-w-2xl">
          <p className="text-gold text-xs font-semibold tracking-wide uppercase">
            {firstValueChallenge
              ? "Three-step value experiment"
              : "Three-step execution path"}
          </p>
          <h2 className="mt-3 text-2xl font-semibold">
            Make each milestone observable.
          </h2>
          <p className="text-muted mt-2 leading-7">
            A milestone is complete only when you can point to honest proof, not
            when time has passed or the work merely feels finished.
          </p>
        </div>
        <div className="mt-6 grid gap-5">
          {[1, 2, 3].map((number) => (
            <fieldset
              key={number}
              className="border-border bg-background/30 rounded-2xl border p-5 sm:p-6"
            >
              <legend className="text-gold px-2 text-xs font-semibold tracking-wide uppercase">
                Milestone {number}
              </legend>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor={`milestone${number}Title`}
                    className="text-sm font-semibold"
                  >
                    Milestone {number} title
                  </label>
                  <input
                    id={`milestone${number}Title`}
                    name={`milestone${number}Title`}
                    required
                    minLength={3}
                    maxLength={100}
                    defaultValue={
                      firstValueChallenge
                        ? number === 1
                          ? "Find the problem and shape the offer"
                          : number === 2
                            ? "Deliver the smallest useful version"
                            : "Collect feedback, reflect and improve"
                        : number === 1
                          ? "Understand and define"
                          : number === 2
                            ? "Build the smallest useful version"
                            : "Test, learn and improve"
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor={`milestone${number}Outcome`}
                    className="text-sm font-semibold"
                  >
                    Intended outcome
                  </label>
                  <textarea
                    id={`milestone${number}Outcome`}
                    name={`milestone${number}Outcome`}
                    required
                    minLength={10}
                    maxLength={500}
                    className={textareaClass}
                    placeholder="What useful result should this step create?"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`milestone${number}Signal`}
                    className="text-sm font-semibold"
                  >
                    Honest completion signal
                  </label>
                  <textarea
                    id={`milestone${number}Signal`}
                    name={`milestone${number}Signal`}
                    required
                    minLength={10}
                    maxLength={400}
                    className={textareaClass}
                    placeholder="What evidence will show this step is complete?"
                  />
                </div>
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      <div>
        <Button type="submit" disabled={pending}>
          {pending
            ? firstValueChallenge
              ? "Starting First Value Challenge…"
              : "Creating private Project…"
            : firstValueChallenge
              ? "Start My First Value Challenge"
              : "Create My Builder Project"}
        </Button>
        {pending ? (
          <p role="status" className="text-muted mt-3 text-sm">
            Connecting your Quest proof to a focused execution path…
          </p>
        ) : null}
        {state.status === "error" ? (
          <p role="alert" className="text-error mt-3 text-sm">
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
