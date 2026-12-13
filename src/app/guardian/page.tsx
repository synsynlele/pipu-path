import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { requestStudentGallery } from "@/modules/builder-feed/student-gallery-actions";
import {
  canOperateStudentWork,
  getParticipantAccess,
} from "@/modules/builder-feed/student-gallery-operator";
import { loadGalleryGuardianState } from "@/modules/builder-feed/student-gallery";
import { Surface } from "@/components/ui/surface";
import { loadStudentDraftGuardian } from "@/modules/builder-feed/student-drafts";
import { requestStudentDraftPermission } from "@/modules/builder-feed/student-draft-actions";
import {
  grantGuardianAuthorizationAction,
  setGuardianSchoolNetworkAction,
} from "@/modules/identity/application/guardian-actions";
import {
  getIdentityState,
  listGuardianManagedBuilders,
} from "@/modules/identity/infrastructure/identity-dal";

export const metadata: Metadata = {
  title: "Guardian approval",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuardianApprovalPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    error?: string;
    drafts?: string;
    gallery?: string;
  }>;
}) {
  const identity = await getIdentityState();
  if (!identity.user) redirect("/login?next=/guardian");
  if (!identity.profile || identity.checkpoint?.status !== "completed") {
    redirect("/onboarding/identity");
  }
  if (identity.profile.is_minor) redirect("/onboarding/guardian");

  const [params, builders, drafts, gallery, operator, participant] =
    await Promise.all([
      searchParams,
      listGuardianManagedBuilders(),
      loadStudentDraftGuardian(),
      loadGalleryGuardianState(),
      canOperateStudentWork(),
      getParticipantAccess(),
    ]);

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10 sm:px-6">
      <Surface className="p-6 sm:p-8">
        <p className="text-primary text-sm font-semibold tracking-[0.12em] uppercase">
          Parent / legal guardian
        </p>
        <h1 className="text-navy mt-2 text-3xl font-bold">
          Approve a young Builder
        </h1>
        <p className="text-muted mt-3 text-sm leading-6">
          Enter the one-time code shared with you by the young person. Approval
          confirms that you are their parent or legal guardian and consent to
          their use of PipuPath under the current youth safeguards.
        </p>

        {operator ||
        participant?.open ||
        (participant && participant.status !== "not_requested") ? (
          <nav
            aria-label="Student Work access"
            className="my-3 flex flex-wrap gap-3 text-sm"
          >
            {operator ? (
              <Link href="/builder-feed/guardian-review">
                Student Work access review
              </Link>
            ) : null}
            {participant?.open ||
            (participant && participant.status !== "not_requested") ? (
              <Link href="/builder-feed/participant">Participant access</Link>
            ) : null}
          </nav>
        ) : null}
        {params.status === "approved" ? (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            Approval recorded. The young Builder can now refresh PipuPath and
            continue.
          </div>
        ) : null}
        {params.status === "social_updated" ? (
          <p role="status" className="mt-4 text-sm">
            School networking permission updated.
          </p>
        ) : null}
        {params.error ? (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            That code could not be approved. Check the code, expiry and your
            adult account, then try again.
          </div>
        ) : null}

        <form
          action={grantGuardianAuthorizationAction}
          className="mt-6 space-y-5"
        >
          <label className="block">
            <span className="text-sm font-medium">Guardian code</span>
            <input
              required
              name="code"
              minLength={16}
              maxLength={20}
              autoCapitalize="characters"
              autoComplete="off"
              className="border-border bg-panel-raised focus:border-primary mt-2 min-h-12 w-full rounded-xl border px-3 font-mono tracking-[0.12em] uppercase"
              placeholder="AB12CD34EF56GH78"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Your relationship</span>
            <select
              required
              name="relationship"
              defaultValue=""
              className="border-border bg-panel-raised focus:border-primary mt-2 min-h-12 w-full rounded-xl border px-3"
            >
              <option value="" disabled>
                Select one
              </option>
              <option value="parent">Parent</option>
              <option value="legal_guardian">Legal guardian</option>
            </select>
          </label>

          <label className="flex items-start gap-3 text-sm leading-6">
            <input
              required
              type="checkbox"
              name="declaration"
              className="mt-1 size-5"
            />
            <span>
              I confirm that I am 18 or older, I am this young person&apos;s
              parent or legal guardian, and I approve their use of PipuPath
              under the current Terms, Privacy Notice and youth safeguards.
            </span>
          </label>

          <Button type="submit" className="w-full">
            Approve young Builder
          </Button>
        </form>
        {drafts &&
        (drafts.open || drafts.requests.length) &&
        builders.some((b) => b.ageBand !== "under_13") ? (
          <section className="mt-8 border-t pt-6">
            <h2 className="text-navy text-xl font-semibold">
              Private project drafts
            </h2>
            <p className="text-muted mt-2 text-sm">
              Ask once for your young Builder to save private notes about what
              they made. This permission doesn’t allow video uploads or sharing
              with anyone.
            </p>
            {params.drafts ? (
              <p role="status" className="mt-2 text-sm">
                {params.drafts === "requested"
                  ? "Request recorded. Access stays off until verified."
                  : params.drafts === "withdrawn"
                    ? "Permission withdrawn."
                    : "Could not update project draft permission."}
              </p>
            ) : null}
            {builders
              .filter((b) => b.ageBand !== "under_13")
              .map((builder) => {
                const state = drafts.requests.find(
                  (r) => r.link === builder.requestId,
                )?.state;
                const canWithdraw = state === "pending" || state === "approved";
                if (!drafts.open && !canWithdraw) return null;
                return (
                  <form
                    key={builder.requestId}
                    action={requestStudentDraftPermission}
                    className="border-border mt-3 rounded-xl border p-3"
                  >
                    <p className="font-semibold">{builder.minorName}</p>
                    <input
                      type="hidden"
                      name="link"
                      value={builder.requestId}
                    />
                    <input
                      type="hidden"
                      name="command"
                      value={canWithdraw ? "withdraw" : "request"}
                    />
                    {!canWithdraw ? (
                      <label className="my-3 flex items-start gap-2 text-sm">
                        <input type="checkbox" name="acceptance" required />I
                        consent to private project drafts for this Builder. I
                        can withdraw permission here.
                      </label>
                    ) : (
                      <p className="my-2 text-sm">
                        {state === "approved"
                          ? "Permission verified."
                          : "Awaiting verification."}
                      </p>
                    )}
                    <Button type="submit" variant="secondary">
                      {canWithdraw ? "Withdraw permission" : "Request access"}
                    </Button>
                  </form>
                );
              })}
          </section>
        ) : null}
        {gallery && (gallery.open || gallery.requests.length > 0) ? (
          <section
            className="mt-8 border-t pt-6"
            aria-label="Builder Feed project permission"
          >
            <h2 className="text-navy text-xl font-semibold">
              Builder Feed project permission
            </h2>
            <p className="text-muted mt-2 text-sm">
              One permission lets your young Builder save projects privately,
              watch project clips and choose to share their own clips with
              approved, signed-in PipuPath participants. People who know their
              exact @username can find a clip while it is shared. Project clips
              aren’t public and do not offer private messaging. You can withdraw
              permission here at any time.
            </p>
            {params.gallery ? (
              <p role="status" className="mt-2 text-sm">
                {params.gallery === "requested"
                  ? "Request recorded for verification."
                  : params.gallery === "withdrawn"
                    ? "Builder Feed project permission withdrawn."
                    : "Could not update Builder Feed project permission."}
              </p>
            ) : null}
            {builders
              .filter((builder) => builder.ageBand !== "under_13")
              .map((builder) => {
                const status = gallery.requests.find(
                  (r) => r.link === builder.requestId,
                )?.state;
                const canWithdraw =
                  status === "pending" || status === "approved";
                if (!gallery.open && !canWithdraw) return null;
                return (
                  <form
                    key={builder.requestId}
                    action={requestStudentGallery}
                    className="border-border mt-3 rounded-xl border p-3"
                  >
                    <p className="mb-2 font-semibold">{builder.minorName}</p>
                    <input
                      type="hidden"
                      name="link"
                      value={builder.requestId}
                    />
                    <input
                      type="hidden"
                      name="choice"
                      value={canWithdraw ? "withdraw" : "request"}
                    />
                    {canWithdraw ? (
                      <p className="my-2 text-sm">
                        {status === "approved"
                          ? "Permission verified."
                          : "Awaiting verification."}
                      </p>
                    ) : (
                      <label className="my-3 flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="acknowledge"
                          required
                          className="mt-1"
                        />
                        I consent to private project drafts and to my young
                        Builder choosing to share project clips with the
                        approved, signed-in PipuPath participants described
                        here.
                      </label>
                    )}
                    <Button type="submit" variant="secondary">
                      {canWithdraw
                        ? "Withdraw Builder Feed project permission"
                        : "Request Builder Feed project access"}
                    </Button>
                  </form>
                );
              })}
          </section>
        ) : null}
        {builders.length > 0 ? (
          <section className="mt-8 border-t pt-6">
            <h2 className="text-navy text-xl font-semibold">
              Manage school networking
            </h2>
            <p className="text-muted mt-2 text-sm leading-6">
              School networking is off by default. Only you can enable or
              disable it for an approved Builder aged 13–17 who attends a
              participating school. Under-13s cannot use it.
            </p>
            <div className="mt-4 space-y-4">
              {builders.map((builder) => (
                <div
                  key={builder.requestId}
                  className="border-border rounded-xl border p-4"
                >
                  <p className="font-semibold">{builder.minorName}</p>
                  <p className="text-muted mt-1 text-sm">
                    School network:{" "}
                    {builder.schoolNetworkEnabled ? "Enabled" : "Disabled"}
                  </p>
                  {builder.ageBand !== "under_13" ? (
                    <form
                      action={setGuardianSchoolNetworkAction}
                      className="mt-3"
                    >
                      <input
                        type="hidden"
                        name="requestId"
                        value={builder.requestId}
                      />
                      <input
                        type="hidden"
                        name="enabled"
                        value={builder.schoolNetworkEnabled ? "false" : "true"}
                      />
                      <Button type="submit" variant="secondary">
                        {builder.schoolNetworkEnabled
                          ? "Disable school networking"
                          : "Enable school networking"}
                      </Button>
                    </form>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </Surface>
    </main>
  );
}
