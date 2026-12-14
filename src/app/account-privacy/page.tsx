import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { BuildShell } from "@/modules/real-build/ui/build-shell";
import { BuildHero } from "@/modules/real-build/ui/build-hero";
import {
  getIdentityState,
  getGuardianAuthorizationState,
} from "@/modules/identity/infrastructure/identity-dal";
import { WithdrawParentApprovalForm } from "@/modules/identity/ui/withdraw-parent-approval-form";

import { loadStudentDrafts } from "@/modules/builder-feed/student-drafts";
import { ProjectDrafts } from "../builder-feed/project-drafts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Account and privacy",
  robots: { index: false, follow: false },
};

export default async function AccountPrivacyPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const identity = await getIdentityState();
  if (!identity.user) redirect("/login?next=/account-privacy");
  const isMinor = identity.profile?.is_minor === true;
  const [approval, drafts, { result }] = await Promise.all([
    isMinor ? getGuardianAuthorizationState() : null,
    isMinor && feedEnabled() ? loadStudentDrafts() : null,
    searchParams,
  ]);
  return (
    <BuildShell>
      <main id="main-content">
        <BuildHero
          eyebrow="YOUR ACCOUNT"
          title="Account and privacy"
          description="Manage your account and keep control of your private work."
          art="lighthouse"
        />
        <div className="journey-body space-y-6">
          {approval?.status === "parent_declared" ? (
            <section className="space-y-4">
              <h2 className="text-lg font-semibold">
                Parent approval for private learning
              </h2>
              <p className="text-muted text-sm leading-6">
                A parent declaration was saved on this account. Withdrawing it
                pauses private learning. It does not delete your account or
                completed work.
              </p>
              <WithdrawParentApprovalForm />
            </section>
          ) : null}
          {feedEnabled() && identity.profile?.is_minor && (
            <p>
              <Link href="/onboarding/guardian?feed=1" className="underline">
                Manage Feed permissions
              </Link>
            </p>
          )}
          {isMinor && feedEnabled() && (drafts?.has_saved || result) && (
            <details open={Boolean(result)}>
              <summary>Saved project drafts</summary>
              <ProjectDrafts state={drafts} result={result} />
            </details>
          )}
          <p>
            <Link href="/privacy" className="underline">
              Read the Privacy Notice
            </Link>
          </p>
          <p>
            <Link href="/account-deletion" className="underline">
              Request account and data deletion
            </Link>
          </p>
          <p>
            <Link href="/you" className="underline">
              Back to your work
            </Link>
          </p>
        </div>
      </main>
    </BuildShell>
  );
}
