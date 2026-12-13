import { BuildShell } from "@/modules/real-build/ui/build-shell";
import {
  feedEnabled,
  isStudentSharingAge,
} from "@/modules/builder-feed/contract";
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

  let canUseAdultTools = false;
  let projects: Awaited<
    ReturnType<
      typeof import("@/modules/builder-feed/student-drafts").loadStudentDrafts
    >
  > = null;
  try {
    if (identity.profile?.is_minor) {
      const { loadStudentDrafts } =
        await import("@/modules/builder-feed/student-drafts");
      projects = await loadStudentDrafts(false);
    } else {
      const { hasBuilderAccess } = await import("@/modules/builder-feed/dal");
      canUseAdultTools = await hasBuilderAccess();
    }
  } catch {
    // The safe links stay available even if the capability check fails.
  }
  return (
    <BuildShell
      sharedNavigation={
        <FeedNavigation
          docked
          publicAudience={publicWelcomeEnabled()}
          canUseAdultTools={canUseAdultTools}
          canPostProject={projects?.quick_clips_allowed}
          canStartSharing={
            identity.profile?.is_minor === true &&
            isStudentSharingAge(identity.profile.age_band)
          }
          canShareProject={projects?.gallery_allowed}
          canManageProjects={projects?.allowed || projects?.has_saved}
        />
      }
    >
      {children}
    </BuildShell>
  );
}
