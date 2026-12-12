import Link from "next/link";
import { redirect } from "next/navigation";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { PowerDistrictFrame } from "@/modules/city/ui/power-district-frame";

async function hasBuilderFeedAccess() {
  if (!feedEnabled()) return false;
  try {
    const { feedClient } = await import("@/modules/builder-feed/dal");
    const { rpc } = await feedClient();
    const result = await rpc("builder_feed_me", {});
    return !result.error && result.data === true;
  } catch {
    return false;
  }
}
export default async function HomePage() {
  if (await hasBuilderFeedAccess()) redirect("/builder-feed");
  return (
    <main id="main-content" className="min-h-svh bg-[#102c34]">
      <h1 className="sr-only">PipuPath · The Unbuilt City</h1>
      <PowerDistrictFrame
        showFeedEntrance={feedEnabled()}
        questHref="/real-quests"
        questLabel="Start my real Quest"
        welcome
      />
      <noscript>
        <p>
          The city needs JavaScript.{" "}
          <Link href="/real-quests">Continue my journey</Link>
        </p>
      </noscript>
    </main>
  );
}
