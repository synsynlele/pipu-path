import type { Metadata } from "next";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { UnbuiltCityExperience } from "@/modules/city/ui/unbuilt-city-experience";
import { requireAuthenticatedIdentity } from "@/modules/identity/infrastructure/identity-dal";

export const metadata: Metadata = {
  title: "The Unbuilt City · Play",
  robots: { index: false, follow: false },
};
export default async function CityPage() {
  await requireAuthenticatedIdentity();
  const canReturnToFeed =
    feedEnabled() &&
    (await import("@/modules/builder-feed/dal")
      .then(({ hasBuilderAccess }) => hasBuilderAccess())
      .catch(() => false));
  return (
    <UnbuiltCityExperience
      feedHref={canReturnToFeed ? "/builder-feed" : undefined}
      questHref="/real-quests"
      questLabel="Real Quests →"
      cloudEligible
    />
  );
}
