import { builderLandingPath } from "@/modules/builder-feed/contract";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { publicWelcomeEnabled } from "@/modules/builder-feed/welcome";
import { OnboardingShell } from "@/components/onboarding/onboarding-shell";
import { Surface } from "@/components/ui/surface";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { adultIntakeApplies } from "@/modules/identity/infrastructure/adult-intake";
import { CheckpointForm } from "@/modules/identity/ui/checkpoint-form";

export const metadata: Metadata = {
  title: "Identity setup",
  robots: { index: false, follow: false },
};

export default async function IdentityCheckpointPage() {
  const state = await getIdentityState();
  if (!state.user) redirect("/login?next=/onboarding/identity");
  if (state.checkpoint?.status === "completed") redirect(builderLandingPath());
  if (
    publicWelcomeEnabled() &&
    state.user.user_metadata?.builder_feed_visibility_notice !==
      "welcome-public-v1"
  )
    redirect("/onboarding/feed-visibility");

  const adultOnly = await adultIntakeApplies();

  return (
    <OnboardingShell
      activeStep={1}
      title="Let’s get you ready to build."
      description="Tell us what to call you, then choose your privacy settings."
    >
      <Surface className="p-5 sm:p-7">
        <CheckpointForm adultOnly={adultOnly} />
      </Surface>
    </OnboardingShell>
  );
}
