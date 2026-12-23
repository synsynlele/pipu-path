import { getCurrentPlatformAdminRole } from "@/modules/admin/infrastructure/admin-dal";
import { displayedQuestGuide } from "@/modules/real-build/domain/curated-guide";
import { BuildHero } from "@/modules/real-build/ui/build-hero";
import type { Metadata } from "next";
import Link from "next/link";
import { FreshFeedLink } from "../builder-feed/fresh-feed-link";
import { z } from "zod";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { getBuildHome } from "@/modules/real-build/infrastructure/dal";
import { isRetiredPaperworkChallenge } from "@/modules/real-build/domain/build";
import { savedNoteState } from "@/modules/real-build/domain/next-move-note";
import { NextMoveCard } from "@/modules/real-build/ui/next-move-card";
import { PathwayTiles } from "@/modules/real-build/ui/pathway-tiles";
import { QuestChangeCard } from "@/modules/real-build/ui/change-card";
import { BuildChoiceForm } from "@/modules/real-build/ui/choice-form";
export const metadata: Metadata = {
  title: "Real Quests",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export default async function RealQuestsPage({
  searchParams,
}: {
  searchParams?: Promise<{ inspiration?: string }>;
}) {
  const home = await getBuildHome();
  const adminRole = await getCurrentPlatformAdminRole().catch(() => null);
  const source = (await searchParams)?.inspiration;
  let inspired: string | null = null;
  if (feedEnabled() && z.uuid().safeParse(source).success) {
    try {
      const { feedClient } = await import("@/modules/builder-feed/dal");
      const { rpc } = await feedClient();
      const result = await rpc("builder_feed_inspiration", { p_id: source });
      if (!result.error && typeof result.data === "string")
        inspired = result.data;
    } catch {
      /* Real Quests remains available when feed inspiration is unavailable. */
    }
  }
  const latestRecorded = home.history.find(
    (attempt) => attempt.status === "recorded",
  );
  return (
    <main id="main-content">
      <BuildHero
        eyebrow="YOUR REAL-WORLD ADVENTURE"
        title="Build something useful."
        description="Turn a real problem into a working solution. Build it, test it, then make it better."
      />
      <div className="journey-body">
        {inspired && (
          <p className="build-card mt-4">
            Inspired by “{inspired}”.{" "}
            {home.current
              ? "Your current quest stays in place."
              : "Describe your own version below."}
          </p>
        )}
        {home.current ? (
          <NextMoveCard
            id={home.current.id}
            title={home.current.challenge.title}
            steps={displayedQuestGuide(home.current).steps}
            note={savedNoteState(home.current.draft)}
            needsReplacement={isRetiredPaperworkChallenge(
              home.current.challenge,
            )}
          />
        ) : (
          <>
            <div className="mt-6" aria-labelledby="bring-your-problem">
              <h2 id="bring-your-problem" className="text-xl font-extrabold">
                Bring your own problem
              </h2>
              <p className="mt-1 text-sm leading-6">
                Start with something you want to make better, right where you
                are.
              </p>
              <BuildChoiceForm />
            </div>
            {latestRecorded ? (
              <QuestChangeCard attempt={latestRecorded} />
            ) : null}
          </>
        )}
        <PathwayTiles />
        <Link
          href="/real-quests/by-setting"
          className="mt-4 flex min-h-11 items-center justify-between gap-2 rounded-xl border border-[#d9ceef] px-4 py-3 text-sm font-bold text-[#47317f] focus-visible:outline-2 focus-visible:outline-[#5b3dd4]"
        >
          <span>Find a Quest for where you are</span>
          <span aria-hidden="true">→</span>
        </Link>
        <section
          className="text-muted mt-7 grid grid-cols-3 gap-3 text-center text-xs font-semibold"
          aria-label="How Real Quests works"
        >
          <p>1. Try a small build</p>
          <p>2. Save honest evidence</p>
          <p>3. Grow to harder levels</p>
        </section>
        {feedEnabled() && (
          <div className="mt-6">
            <FreshFeedLink>See what other builders are creating</FreshFeedLink>
          </div>
        )}
        <Link href="/you" className="mt-7 inline-block py-3 text-sm font-bold">
          My progress and saved attempts →
        </Link>
        <Link href="/projects" className="block py-3 text-sm font-bold">
          My real-world projects →
        </Link>
        {adminRole && (
          <Link href="/admin" className="block py-3 text-sm font-bold">
            Open Mission Control →
          </Link>
        )}
      </div>
    </main>
  );
}
