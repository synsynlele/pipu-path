import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { loadStudentOperatorQueue } from "@/modules/builder-feed/student-gallery-operator";
import { decideStudentWorkAccess } from "@/modules/builder-feed/student-gallery-operator-actions";
import { InviteBuilder } from "./invite-builder";
export const metadata: Metadata = {
  title: "Student Work access review · PipuPath",
  robots: { index: false, follow: false },
};

export default async function StudentWorkOperatorPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; offset?: string; result?: string }>;
}) {
  if (!feedEnabled()) notFound();
  const params = await searchParams;
  const state = params.state === "approved" ? "approved" : "pending";
  const offset = /^\d{1,3}$/.test(params.offset ?? "")
    ? Math.min(980, Number(params.offset))
    : 0;
  const queue = await loadStudentOperatorQueue(state, offset);
  if (!queue) notFound();
  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl px-4 py-8">
      <Link
        href="/builder-feed"
        className="text-primary font-semibold underline"
      >
        Back to Builder Feed
      </Link>
      <Surface className="mt-4 p-5 sm:p-7">
        <h1 className="text-navy text-2xl font-bold">
          Student Work access review
        </h1>
        <p className="text-muted mt-2 text-sm">
          Complete checks outside PipuPath through your approved private
          process. Do not upload documents or add contact information here. A
          receipt records the decision, not private evidence.
        </p>
        <InviteBuilder />
        <Link
          className="text-primary block font-semibold underline"
          href="/builder-feed/build-check/review"
        >
          Review real builds
        </Link>
        <nav
          className="my-4 flex flex-wrap gap-4"
          aria-label="Access review status"
        >
          <Link
            href="/builder-feed/guardian-review"
            aria-current={state === "pending" ? "page" : undefined}
          >
            Pending requests
          </Link>
          <Link href="/builder-feed/guardian-review/on-device">
            On-device requests
          </Link>
          <Link
            href="/builder-feed/guardian-review?state=approved"
            aria-current={state === "approved" ? "page" : undefined}
          >
            Current approvals
          </Link>
        </nav>
        {params.result ? (
          <p role="status" className="my-3">
            {params.result === "recorded"
              ? "Decision recorded."
              : "No change recorded. Confirm the request and checks before retrying."}
          </p>
        ) : null}
        {queue.entries.length ? (
          <ul className="space-y-4" aria-label="Student Work requests">
            {queue.entries.map((entry) => (
              <li
                key={entry.kind + entry.id}
                className="space-y-3 rounded-xl border p-3"
              >
                <p className="font-semibold">
                  {entry.kind === "guardian"
                    ? "Linked guardian"
                    : "Participant"}{" "}
                  {entry.requester
                    ? "@" + entry.requester
                    : "(handle unavailable)"}
                </p>
                {entry.kind === "guardian" ? (
                  <p className="text-sm">
                    Young Builder:{" "}
                    {entry.student
                      ? "@" + entry.student
                      : "(handle unavailable)"}
                  </p>
                ) : null}
                {entry.expires ? (
                  <p className="text-sm">
                    Expires {entry.expires.slice(0, 10)} UTC.
                  </p>
                ) : null}
                {entry.state === "pending" ? (
                  <>
                    <form
                      action={decideStudentWorkAccess}
                      className="space-y-2"
                    >
                      <input type="hidden" name="kind" value={entry.kind} />
                      <input type="hidden" name="request" value={entry.id} />
                      <input type="hidden" name="choice" value="approve" />
                      <label className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="verified"
                          required
                          className="mt-1"
                        />
                        {entry.kind === "guardian"
                          ? "I verified the young Builder’s age, this guardian’s authority, and their consent for this specific audience outside the app."
                          : "I verified this adult’s identity and community participation, and confirmed the request outside the app."}
                      </label>
                      <label className="block text-sm">
                        Access expires after
                        <select
                          name="days"
                          className="ml-2 rounded border p-1"
                          defaultValue="90"
                        >
                          <option value="30">30 days</option>
                          <option value="90">90 days</option>
                          <option value="180">180 days</option>
                          <option value="365">365 days</option>
                        </select>
                      </label>
                      <Button
                        type="submit"
                        disabled={
                          !entry.requester ||
                          (entry.kind === "guardian" && !entry.student)
                        }
                      >
                        Approve verified request
                      </Button>
                    </form>
                    <form action={decideStudentWorkAccess}>
                      <input type="hidden" name="kind" value={entry.kind} />
                      <input type="hidden" name="request" value={entry.id} />
                      <Button
                        type="submit"
                        variant="secondary"
                        name="choice"
                        value="decline"
                      >
                        Decline request
                      </Button>
                    </form>
                  </>
                ) : (
                  <form action={decideStudentWorkAccess}>
                    <input type="hidden" name="kind" value={entry.kind} />
                    <input type="hidden" name="request" value={entry.id} />
                    <Button
                      type="submit"
                      variant="secondary"
                      name="choice"
                      value="revoke"
                    >
                      Revoke access
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">
            No {state === "pending" ? "pending requests" : "current approvals"}.
          </p>
        )}
        {offset > 0 || queue.more ? (
          <nav className="mt-4 flex gap-4" aria-label="Access review pages">
            {offset > 0 ? (
              <Link
                href={`/builder-feed/guardian-review?state=${state}&offset=${Math.max(0, offset - 20)}`}
              >
                Previous
              </Link>
            ) : null}
            {queue.more && offset < 980 ? (
              <Link
                href={`/builder-feed/guardian-review?state=${state}&offset=${offset + 20}`}
              >
                Next
              </Link>
            ) : null}
          </nav>
        ) : null}
      </Surface>
    </main>
  );
}
