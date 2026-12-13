import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  feedEnabled,
  isStudentSharingAge,
} from "@/modules/builder-feed/contract";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { Button } from "@/components/ui/button";
import { feedClient } from "@/modules/builder-feed/dal";
import { submitOnDeviceGuardian } from "@/modules/builder-feed/on-device-guardian-actions";
import { StudentAccessForm } from "./form";

export default async function StudentAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ guardian?: string }>;
}) {
  if (!feedEnabled()) notFound();
  const state = await getIdentityState();
  if (!state.user) redirect("/login?next=/builder-feed/student-access");
  if (!state.profile || state.checkpoint?.status !== "completed")
    redirect("/onboarding/identity");
  if (!state.profile.is_minor || !isStudentSharingAge(state.profile.age_band))
    notFound();

  const { rpc } = await feedClient();
  const { data, error } = await rpc(
    "builder_feed_on_device_guardian_status",
    {},
  );
  const params = await searchParams;
  if (
    !error &&
    [
      "ready",
      "expired",
      "pending",
      "approved",
      "declined",
      "withdrawn",
    ].includes(String(data))
  ) {
    const canSubmit = ["ready", "expired", "declined", "withdrawn"].includes(
      String(data),
    );
    return (
      <main id="main-content" className="mx-auto max-w-xl space-y-4 px-5 py-8">
        <Link
          href="/builder-feed"
          className="inline-flex min-h-11 items-center underline"
        >
          Back to Feed
        </Link>
        <h1 className="text-2xl font-bold">
          Hand this phone to your parent or guardian
        </h1>
        <p>
          Approved builders signed in to PipuPath can see shared projects.
          Student videos do not appear on the public welcome screen. KAEC checks
          the request once before sharing is enabled.
        </p>
        <p>
          Only the authorised reviewer sees the name you enter. It is never
          shown on the Feed.
        </p>
        {params.guardian === "not-saved" && (
          <p role="alert">
            This update couldn’t be saved. If you just withdrew or were
            declined, wait one hour before requesting again.
          </p>
        )}
        {data === "pending" && (
          <p role="status">
            Waiting for KAEC review. Nothing can be shared yet.
          </p>
        )}
        {data === "approved" && (
          <p role="status">
            KAEC approved the request. Return to Feed and use + to post.
          </p>
        )}
        {data === "declined" && (
          <p role="status">KAEC did not approve this request.</p>
        )}
        {data === "withdrawn" && <p role="status">Permission was withdrawn.</p>}
        {canSubmit && (
          <form action={submitOnDeviceGuardian} className="space-y-3">
            <label className="block">
              Parent or legal guardian’s full name
              <input
                name="guardian-name"
                autoComplete="off"
                minLength={2}
                maxLength={120}
                required
                className="mt-1 block w-full rounded-lg border p-3"
              />
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="notice" required />
              <span>
                I am this student’s parent or legal guardian. I understand who
                can watch their videos, and I agree to project sharing if KAEC
                verifies this request.
              </span>
            </label>
            <Button type="submit">Acknowledge and send for verification</Button>
          </form>
        )}
        {(data === "pending" || data === "approved") && (
          <form action={submitOnDeviceGuardian}>
            <Button
              type="submit"
              name="choice"
              value="withdraw"
              variant="secondary"
            >
              Withdraw permission
            </Button>
          </form>
        )}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl space-y-4 px-5 py-8">
      <Link
        href="/builder-feed"
        className="inline-flex min-h-11 items-center underline"
      >
        Back to Feed
      </Link>
      <h1 className="text-2xl font-bold">Set up project sharing</h1>
      <p>
        Ask your parent or legal guardian to link their own PipuPath account and
        request Builder Feed project permission. Private learning approval on
        this phone does not turn on sharing.
      </p>
      <StudentAccessForm />
      <p>
        After the one-time review, return to Feed and use the same post button.
        There’s no approval for each video.
      </p>
    </main>
  );
}
