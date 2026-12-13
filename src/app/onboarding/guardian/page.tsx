import { builderLandingPath } from "@/modules/builder-feed/contract";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingShell } from "@/components/onboarding/onboarding-shell";
import { Surface } from "@/components/ui/surface";
import {
  setupPath,
  setupReturnPath,
} from "@/modules/identity/application/redirects";
import { ParentApprovalForm } from "@/modules/identity/ui/parent-approval-form";
import {
  getGuardianAuthorizationState,
  getIdentityState,
} from "@/modules/identity/infrastructure/identity-dal";

export const metadata: Metadata = {
  title: "Guardian approval",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function GuardianOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = setupReturnPath((await searchParams).next);
  const identity = await getIdentityState();
  if (!identity.user) redirect("/login?next=/onboarding/guardian");
  if (!identity.profile || identity.checkpoint?.status !== "completed") {
    redirect(setupPath("/onboarding/identity", next));
  }
  if (!identity.profile.is_minor) redirect(next ?? builderLandingPath());

  const guardian = await getGuardianAuthorizationState();
  if (guardian?.status === "granted" || guardian?.status === "parent_declared")
    redirect(next ?? builderLandingPath());

  return (
    <OnboardingShell
      activeStep={1}
      title="Parent or guardian approval"
      description="Hand this device to your parent or legal guardian so they can approve private learning."
    >
      <Surface className="p-5 sm:p-7">
        <ParentApprovalForm next={next} />
      </Surface>
    </OnboardingShell>
  );
}
