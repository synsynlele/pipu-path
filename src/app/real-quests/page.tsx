import { BuildHero } from "@/modules/real-build/ui/build-hero";
import type { Metadata } from "next";
import Link from "next/link";
import { getBuildHome } from "@/modules/real-build/infrastructure/dal";
import { isRetiredPaperworkChallenge } from "@/modules/real-build/domain/build";
import { savedNoteState } from "@/modules/real-build/domain/next-move-note";
import { NextMoveCard } from "@/modules/real-build/ui/next-move-card";
import { practiceStarters } from "@/modules/real-build/domain/builder-starters";
import { BuildChoiceForm } from "@/modules/real-build/ui/choice-form";
export const metadata: Metadata = {
  title: "Real Quests",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export default async function RealQuestsPage() {
  const home = await getBuildHome();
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
        {home.current ? (
          <NextMoveCard
            id={home.current.id}
            title={home.current.challenge.title}
            steps={home.current.challenge.steps}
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
              <section
                className="build-card mt-6"
                aria-labelledby="recent-real-quest"
              >
                <p className="text-xs font-bold text-[#5b3dd4]">
                  YOUR LAST RECORDED TRY
                </p>
                <h2 id="recent-real-quest" className="mt-2 text-lg font-bold">
                  {latestRecorded.challenge.title}
                </h2>
                <p className="mt-2 text-sm leading-6">
                  Pick up what you learned and decide what to change next.
                </p>
                <Link
                  href={`/real-quests/${latestRecorded.id}`}
                  className="mt-2 inline-block py-3 text-sm font-bold text-[#5b3dd4]"
                >
                  See my attempt →
                </Link>
              </section>
            ) : null}
          </>
        )}
        <section
          className="build-card mt-7 space-y-4"
          aria-labelledby="builder-starters"
        >
          <div>
            <p className="text-xs font-bold text-[#5b3dd4]">
              OPTIONAL PATHWAYS
            </p>
            <h2 id="builder-starters" className="mt-2 text-lg font-bold">
              Want an idea to try?
            </h2>
            <p className="mt-2 text-sm leading-6">
              Choose from thirty everyday challenges, or keep working on a
              problem you choose.
            </p>
          </div>
          <ul className="grid gap-2 md:grid-cols-3">
            {[
              {
                id: "finance",
                label: "Financial Intelligence",
                invitation:
                  "Use what you have and make better everyday choices.",
              },
              ...Object.entries(practiceStarters).map(([id, starter]) => ({
                id,
                label: starter.label,
                invitation: starter.invitation,
              })),
            ].map(({ id, label, invitation }) => (
              <li key={id}>
                <Link
                  href={`/real-quests/${id}`}
                  className="block h-full rounded-xl border border-[#d9ceef] p-3 text-sm focus-visible:outline-2 focus-visible:outline-[#5b3dd4]"
                >
                  <span className="block font-bold text-[#5b3dd4]">
                    {label}
                  </span>
                  <span className="mt-1 block">{invitation}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section
          className="mt-7 grid grid-cols-3 gap-3 text-center text-xs font-semibold text-[#77788e]"
          aria-label="How Real Quests works"
        >
          <p>1. Try a small build</p>
          <p>2. Save honest evidence</p>
          <p>3. Grow to harder levels</p>
        </section>
        <Link href="/you" className="mt-7 inline-block py-3 text-sm font-bold">
          My saved attempts →
        </Link>
      </div>
    </main>
  );
}
