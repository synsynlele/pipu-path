import { builderLandingPath } from "@/modules/builder-feed/contract";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { publicWelcomeEnabled } from "@/modules/builder-feed/welcome";
import { OnboardingShell } from "@/components/onboarding/onboarding-shell";
import { Surface } from "@/components/ui/surface";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { adultIntakeApplies } from "@/modules/identity/infrastructure/adult-intake";
import { setupReturnPath } from "@/modules/identity/application/redirects";
import { CheckpointForm } from "@/modules/identity/ui/checkpoint-form";

export const metadata: Metadata = {
  title: "Identity setup",
  robots: { index: false, follow: false },
};

export default async function IdentityCheckpointPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = setupReturnPath((await searchParams).next);
  const state = await getIdentityState();
  if (!state.user) redirect("/login?next=/onboarding/identity");
  if (state.checkpoint?.status === "completed")
    redirect(next ?? builderLandingPath());
  const showFeedNotice =
    publicWelcomeEnabled() &&
    state.user.user_metadata?.builder_feed_visibility_notice !==
      "welcome-public-v1";
  const adultOnly = await adultIntakeApplies();

  return (
    <OnboardingShell
      activeStep={1}
      title="Set up your builder account"
      description="Add your details and review the terms for using PipuPath."
    >
      <Surface className="p-5 sm:p-7">
        <CheckpointForm
          adultOnly={adultOnly}
          showFeedNotice={showFeedNotice}
          next={next}
        />
      </Surface>
    </OnboardingShell>
  );
}
