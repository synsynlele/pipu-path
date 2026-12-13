import { BuildShell } from "@/modules/real-build/ui/build-shell";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { publicWelcomeEnabled } from "@/modules/builder-feed/welcome";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { FeedNavigation } from "../builder-feed/navigation";

export default async function RealQuestsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!feedEnabled()) return <BuildShell>{children}</BuildShell>;
  const identity = await getIdentityState();
  if (!identity.user) return <BuildShell>{children}</BuildShell>;

  let canUseFeedTools = false;
  let publicAudience = false;
  try {
    const { hasBuilderAccess, loadPublicPostingSettings } =
      await import("@/modules/builder-feed/dal");
    canUseFeedTools = await hasBuilderAccess();
    if (canUseFeedTools && publicWelcomeEnabled()) {
      publicAudience = (await loadPublicPostingSettings())?.can_share === true;
    }
  } catch {
    // The safe links stay available even if the capability check fails.
  }
  return (
    <BuildShell
      sharedNavigation={
        <FeedNavigation
          docked
          publicAudience={publicAudience}
          canUseFeedTools={canUseFeedTools}
          canStartSharing={identity.profile?.is_minor === true}
        />
      }
    >
      {children}
    </BuildShell>
  );
}
