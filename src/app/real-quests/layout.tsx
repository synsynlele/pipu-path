import { BuildShell } from "@/modules/real-build/ui/build-shell";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { publicWelcomeEnabled } from "@/modules/builder-feed/welcome";
import { FeedNavigation } from "../builder-feed/navigation";

export default async function RealQuestsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let useShared = false;
  if (feedEnabled()) {
    try {
      const { hasBuilderAccess } = await import("@/modules/builder-feed/dal");
      useShared = await hasBuilderAccess();
    } catch {
      // Existing Quests navigation does not depend on the feed.
    }
  }
  return (
    <BuildShell
      sharedNavigation={
        useShared ? (
          <FeedNavigation docked publicAudience={publicWelcomeEnabled()} />
        ) : undefined
      }
    >
      {children}
    </BuildShell>
  );
}
