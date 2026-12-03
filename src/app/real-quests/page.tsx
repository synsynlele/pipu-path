import { BuildHero } from "@/modules/real-build/ui/build-hero";
import type { Metadata } from "next";
import Link from "next/link";
import { getBuildHome } from "@/modules/real-build/infrastructure/dal";
import { difficultyLabel } from "@/modules/real-build/domain/build";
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
          <section className="build-card mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#5b3dd4]">
                YOUR CURRENT QUEST
              </p>
              <span className="rounded-full border border-[#e2daf7] bg-[#f4f0ff] px-3 py-1 text-xs font-bold text-[#5b3dd4]">
                Level {home.current.difficulty}/5 ·{" "}
                {difficultyLabel(home.current.difficulty)}
              </span>
            </div>
            <p className="mt-3 text-sm font-semibold text-[#345781]">
              {home.current.focus}
            </p>
            {home.current.source === "reviewed" ? (
              <p className="mt-3 text-xs font-semibold text-[#225a91]">
                Reviewed practical starter
              </p>
            ) : null}
            <h2 className="mt-3 text-xl font-bold">
              {home.current.challenge.title}
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#77788e]">
              {home.current.challenge.outcome}
            </p>
            <Link
              href={`/real-quests/${home.current.id}`}
              className="build-primary mt-5 w-full"
            >
              Continue my Quest →
            </Link>
            <p className="mt-3 text-xs text-[#77788e]">
              Your saved work is waiting. You can set this aside from its page.
            </p>
          </section>
        ) : (
          <>
            {latestRecorded ? (
              <section className="build-card mt-6">
                <p className="text-xs font-bold text-[#5b3dd4]">
                  KEEP BUILDING
                </p>
                <h2 className="mt-2 text-lg font-bold">
                  {latestRecorded.challenge.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-[#77788e]">
                  You recorded an attempt. Continue the same solution using what
                  you learned, or start a new Quest below.
                </p>
                <Link
                  href={`/real-quests/${latestRecorded.id}`}
                  className="build-primary mt-4 w-full"
                >
                  Plan a continuation →
                </Link>
              </section>
            ) : null}
            <BuildChoiceForm />
            <section
              className="build-card mt-7 space-y-4"
              aria-labelledby="builder-starters"
            >
              <div>
                <p className="text-xs font-bold text-[#5b3dd4]">
                  OPTIONAL STARTERS
                </p>
                <h2 id="builder-starters" className="mt-2 text-lg font-bold">
                  Want an idea to try?
                </h2>
                <p className="mt-2 text-sm leading-6">
                  Try a short everyday challenge, or keep working on a problem
                  you choose.
                </p>
              </div>
              <ul className="grid gap-2 md:grid-cols-3">
                {[
                  {
                    id: "finance",
                    label: "Financial Intelligence",
                    invitation: "Can you plan a club hangout on a budget?",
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
          </>
        )}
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
