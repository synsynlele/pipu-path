import {
  builderLandingPath,
  feedEnabled,
} from "@/modules/builder-feed/contract";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingShell } from "@/components/onboarding/onboarding-shell";
import { Surface } from "@/components/ui/surface";
import { ParentApprovalForm } from "@/modules/identity/ui/parent-approval-form";
import {
  getGuardianAuthorizationState,
  getIdentityState,
} from "@/modules/identity/infrastructure/identity-dal";

import { feedClient } from "@/modules/builder-feed/dal";
import { FeedPermission } from "./feed-permission";

export const metadata: Metadata = {
  title: "Guardian approval",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuardianOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ feed?: string; result?: string }>;
}) {
  const identity = await getIdentityState();
  if (!identity.user) redirect("/login?next=/onboarding/guardian");
  if (!identity.profile || identity.checkpoint?.status !== "completed") {
    redirect("/onboarding/identity");
  }
  if (!identity.profile.is_minor) redirect(builderLandingPath());

  const query = await searchParams;
  if (feedEnabled() && query.feed === "1") {
    const { rpc } = await feedClient();
    const { data, error } = await rpc(
      "builder_feed_shared_guardian_status",
      {},
    );
    const status = !error && typeof data === "string" ? data : "unavailable";
    return (
      <OnboardingShell
        activeStep={1}
        title="Feed permissions"
        description="Choose what your child can share through PipuPath."
      >
        <Surface className="p-5 sm:p-7">
          <FeedPermission status={status} failed={query.result === "failed"} />
        </Surface>
      </OnboardingShell>
    );
  }

  const guardian = await getGuardianAuthorizationState();
  if (guardian?.status === "granted" || guardian?.status === "parent_declared")
    redirect(builderLandingPath());

  return (
    <OnboardingShell
      activeStep={1}
      title="Parent or guardian approval"
      description="Hand this device to your parent or legal guardian so they can approve private learning."
    >
      <Surface className="p-5 sm:p-7">
        <ParentApprovalForm continueToFeedPermission={feedEnabled()} />
      </Surface>
    </OnboardingShell>
  );
}
