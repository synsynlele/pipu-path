import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { getParticipantAccess } from "@/modules/builder-feed/student-gallery-operator";
import { requestParticipantAccess } from "@/modules/builder-feed/student-gallery-operator-actions";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Participant access · PipuPath",
  robots: { index: false, follow: false },
};

export default async function ParticipantAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  if (!feedEnabled()) notFound();
  if (!(await getIdentityState()).user)
    return (
      <main id="main-content" className="mx-auto w-full max-w-xl px-4 py-8">
        <Surface className="space-y-4 p-5 sm:p-7">
          <h1 className="text-navy text-2xl font-bold">
            Join PipuPath as a builder
          </h1>
          <p>
            Have a PipuPath account? Sign in and request access to builds shared
            with approved participants. An invitation doesn’t grant access by
            itself.
          </p>
          <nav aria-label="Join PipuPath" className="flex flex-wrap gap-4">
            <Link
              className="text-primary font-semibold underline"
              href="/login?next=/builder-feed/participant"
            >
              Sign in
            </Link>
            <Link
              className="text-primary font-semibold underline"
              href="/signup"
            >
              Create account
            </Link>
          </nav>
          <p className="text-sm">
            If you’re new, finish setting up your account, then reopen this
            invitation to request access.
          </p>
        </Surface>
      </main>
    );
  const [state, params] = await Promise.all([
    getParticipantAccess(),
    searchParams,
  ]);
  if (!state) notFound();
  const withdraw = state.status === "pending" || state.status === "approved";
  return (
    <main id="main-content" className="mx-auto w-full max-w-xl px-4 py-8">
      <Link
        href="/builder-feed"
        className="text-primary font-semibold underline"
      >
        Back to Builder Feed
      </Link>
      <Surface className="mt-4 p-5 sm:p-7">
        <h1 className="text-navy text-2xl font-bold">
          Request access to student builds
        </h1>
        <p className="text-muted mt-2 text-sm">
          Use your existing PipuPath account to request access to project posts
          shared with approved community participants. This is not public access
          and gives you no special role or moderation tools.
        </p>
        {params.result === "requested" ? (
          <p role="status" className="mt-2">
            Request recorded.
          </p>
        ) : params.result === "withdrawn" ? (
          <p role="status" className="mt-2">
            Participant access withdrawn.
          </p>
        ) : params.result === "failed" ? (
          <p role="status" className="mt-2">
            Could not update access.
          </p>
        ) : null}
        {state.status === "pending" ? (
          <p className="mt-2 text-sm">Awaiting a one-time verification.</p>
        ) : null}
        {state.status === "approved" ? (
          <Link
            href="/builder-feed"
            className="text-primary mt-3 block font-semibold underline"
          >
            Open Builder Feed
          </Link>
        ) : null}
        {state.status === "expired" ||
        state.status === "declined" ||
        state.status === "revoked" ? (
          <p className="mt-2 text-sm">Participant access: {state.status}.</p>
        ) : null}
        {state.open || withdraw ? (
          <form action={requestParticipantAccess} className="mt-4 space-y-3">
            <input
              type="hidden"
              name="choice"
              value={withdraw ? "withdraw" : "request"}
            />
            {!withdraw ? (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name="acknowledge"
                  required
                  className="mt-1"
                />
                I am requesting participant access on my own account. I will
                respect student privacy and will not copy, distribute or contact
                anyone through a student clip.
              </label>
            ) : null}
            <Button type="submit" variant={withdraw ? "secondary" : "primary"}>
              {withdraw
                ? "Withdraw participant access"
                : "Request participant access"}
            </Button>
          </form>
        ) : (
          <p className="mt-3 text-sm">
            Participant requests aren’t open right now.
          </p>
        )}
      </Surface>
    </main>
  );
}
