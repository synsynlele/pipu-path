import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import {
  grantGuardianAuthorizationAction,
  setGuardianSchoolNetworkAction,
} from "@/modules/identity/application/guardian-actions";
import {
  getIdentityState,
  listGuardianManagedBuilders,
} from "@/modules/identity/infrastructure/identity-dal";

import { loadYouthIntake } from "@/modules/builder-feed/youth-intake";
import { updateYouthViewingRequest } from "@/modules/builder-feed/youth-intake-actions";

export const metadata: Metadata = {
  title: "Guardian approval",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuardianApprovalPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; error?: string; viewing?: string }>;
}) {
  const identity = await getIdentityState();
  if (!identity.user) redirect("/login?next=/guardian");
  if (!identity.profile || identity.checkpoint?.status !== "completed") {
    redirect("/onboarding/identity");
  }
  if (identity.profile.is_minor) redirect("/onboarding/guardian");

  const [params, builders, viewing] = await Promise.all([
    searchParams,
    listGuardianManagedBuilders(),
    loadYouthIntake(),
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
        {viewing && (viewing.open || viewing.requests.length > 0) && (
          <section className="mt-8 border-t pt-6">
            <h2 className="text-navy text-xl font-semibold">
              Reviewed Builder Feed viewing
            </h2>
            <p className="text-muted mt-2 text-sm">
              This is separate from general PipuPath approval. It covers
              reviewed examples and existing Quests only. It does not allow
              posting, comments, or contact with other builders.
            </p>
            {params.viewing === "requested" && (
              <p role="status">
                Request received. Access stays off while we verify it.
              </p>
            )}
            {params.viewing === "withdrawn" && (
              <p role="status">Viewing request withdrawn.</p>
            )}
            {params.viewing === "failed" && (
              <p role="alert">Couldn’t update viewing permission.</p>
            )}
            {builders
              .filter((builder) => ["13_15", "16_17"].includes(builder.ageBand))
              .map((builder) => {
                const state = viewing.requests.find(
                  (r) => r.link === builder.requestId,
                )?.state;
                const canWithdraw = state === "pending" || state === "approved";
                if (
                  !canWithdraw &&
                  (!viewing.open || state === "closed" || state === "expired")
                )
                  return null;
                return (
                  <form
                    key={builder.requestId}
                    action={updateYouthViewingRequest}
                    className="border-border mt-4 space-y-3 rounded-xl border p-4"
                  >
                    <p className="font-semibold">{builder.minorName}</p>
                    <input
                      type="hidden"
                      name="link"
                      value={builder.requestId}
                    />
                    <input
                      type="hidden"
                      name="action"
                      value={canWithdraw ? "withdraw" : "request"}
                    />
                    {canWithdraw ? (
                      <>
                        <p className="text-sm">
                          {state === "approved"
                            ? "Approved"
                            : "Waiting for separate verification"}
                        </p>
                        <Button type="submit" variant="secondary">
                          Withdraw viewing permission
                        </Button>
                      </>
                    ) : (
                      <>
                        <label className="flex gap-3 text-sm leading-6">
                          <input
                            type="checkbox"
                            required
                            name="acceptance"
                            className="size-5"
                          />
                          <span>
                            I consent to reviewed Feed viewing for this Builder.
                            I can withdraw at any time here.
                          </span>
                        </label>
                        <Button type="submit" variant="secondary">
                          Request reviewed viewing
                        </Button>
                      </>
                    )}
                  </form>
                );
              })}
          </section>
        )}
      </Surface>
    </main>
  );
}
