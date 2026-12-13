"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { prepareStudentSharingLink, submitSamePhoneConsent } from "./actions";

const field =
  "block w-full min-h-11 rounded-lg border border-[#526d9d] bg-[#12274b] px-3 text-white";
export function StudentAccessForm() {
  const [state, submit, pending] = useActionState(submitSamePhoneConsent, {
    message: "",
    submitted: false,
  });
  const [backup, generate, generating] = useActionState(
    prepareStudentSharingLink,
    { message: "", code: "" },
  );

  if (state.submitted)
    return (
      <p role="status" className="rounded-xl border border-[#526d9d] p-4">
        {state.message}{" "}
        <Link className="underline" href="/builder-feed">
          Return to Feed
        </Link>
      </p>
    );

  return (
    <>
      <form
        action={submit}
        className="space-y-3 rounded-xl border border-[#526d9d] p-4"
        aria-busy={pending}
      >
        <h2 className="font-bold">Parent or legal guardian only</h2>
        <p className="text-sm">
          Use your own PipuPath account to confirm it’s you. This won’t sign the
          student out.
        </p>
        <label className="block">
          Your PipuPath email
          <input
            type="email"
            className={field}
            name="email"
            required
            maxLength={254}
            autoComplete="off"
          />
        </label>
        <label className="block">
          Your PipuPath password
          <input
            type="password"
            className={field}
            name="password"
            required
            maxLength={128}
            autoComplete="off"
          />
        </label>
        <label className="block">
          Your relationship
          <select
            className={field}
            name="relationship"
            required
            defaultValue=""
          >
            <option value="" disabled>
              Choose one
            </option>
            <option value="parent">Parent</option>
            <option value="legal_guardian">Legal guardian</option>
          </select>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="consent"
            className="mt-1 size-4 shrink-0"
            required
          />
          <span>
            I am 18 or older and am this student’s parent or legal guardian. I
            agree to the{" "}
            <Link href="/terms" className="underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="underline">
              Privacy Notice
            </Link>
            , and consent to linking accounts and letting this student watch and
            share project clips with approved signed-in participants. Their
            clips aren’t public. I can withdraw consent in Guardian approval.
          </span>
        </label>
        <Button type="submit" disabled={pending}>
          {pending ? "Sending consent…" : "Confirm consent"}
        </Button>
        {state.message && <p role="status">{state.message}</p>}
      </form>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold underline">
          Use Google or another sign-in method
        </summary>
        <form
          action={generate}
          className="mt-3 space-y-3"
          aria-busy={generating}
        >
          <p>
            Use{" "}
            <Link href="/guardian" className="underline">
              Guardian approval
            </Link>{" "}
            on your own device or in a private browser window, then request
            Builder Feed project permission.
          </p>
          <Button type="submit" variant="secondary" disabled={generating}>
            {generating ? "Checking…" : "Get my guardian code"}
          </Button>
          {backup.message && <p role="status">{backup.message}</p>}
          {backup.code && (
            <p>
              Share only with your parent or legal guardian:{" "}
              <output className="block font-mono text-lg">{backup.code}</output>
            </p>
          )}
        </form>
      </details>
    </>
  );
}
