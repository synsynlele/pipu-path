import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuthenticatedIdentity } from "@/modules/identity/infrastructure/identity-dal";
import { canTryFinanceStarter } from "@/modules/real-build/domain/finance-starter";
import { BuildHero } from "@/modules/real-build/ui/build-hero";
import { QuestLevelList } from "@/modules/real-build/ui/pathway-quest-library";
import {
  findQuestSetting,
  questSettings,
  questsForSetting,
} from "@/modules/real-build/domain/quest-settings";

export const metadata: Metadata = {
  title: "Browse Real Quests by setting · PipuPath",
  robots: { index: false, follow: false },
};

export default async function QuestSettingPage({
  searchParams,
}: {
  searchParams: Promise<{ setting?: string | string[] }>;
}) {
  const [{ profile }, params] = await Promise.all([
    requireAuthenticatedIdentity(),
    searchParams,
  ]);
  if (!canTryFinanceStarter(profile?.age_band)) notFound();
  const selected = findQuestSetting(params.setting);
  const quests = selected ? questsForSetting(selected.id) : [];
  return (
    <main id="main-content">
      <BuildHero
        eyebrow="REAL QUESTS"
        title="Find a Quest for where you are"
        description="Start with a familiar place and something you’d like to make better."
      />
      <div className="journey-body">
        <Link
          href="/real-quests"
          className="mt-4 inline-block py-3 text-sm font-bold"
        >
          ← Real Quests
        </Link>
        <nav
          aria-label="Quest settings"
          className="mt-3 grid gap-2 sm:grid-cols-3"
        >
          {questSettings.map(({ id, label, hint }) => (
            <Link
              key={id}
              href={`/real-quests/by-setting?setting=${id}`}
              aria-current={selected?.id === id ? "page" : undefined}
              className="min-h-11 rounded-xl border border-[#d9ceef] p-3 text-sm text-[#302057] focus-visible:outline-2 focus-visible:outline-[#5b3dd4] aria-[current=page]:border-[#5b3dd4] aria-[current=page]:bg-[#ede5ff]"
            >
              <span className="block font-bold">{label}</span>
              <span className="mt-1 block leading-5">{hint}</span>
            </Link>
          ))}
        </nav>
        {selected ? (
          <section className="my-6 space-y-4" aria-labelledby="setting-results">
            <h2 id="setting-results" className="text-xl font-extrabold">
              {selected.label} · {quests.length} Quests
            </h2>
            <p className="text-sm leading-6">
              Choose any level. If you already have an active Quest, starting
              one here takes you back to it without replacing your work.
            </p>
            <QuestLevelList key={selected.id} quests={quests} showPathway />
          </section>
        ) : (
          <p className="mt-4 text-sm leading-6">
            Pick a setting to see matching Quests. You can choose any familiar,
            permitted place that fits.
          </p>
        )}
        <Link
          href="/real-quests"
          className="mt-4 inline-block py-3 text-sm font-bold text-[#5b3dd4]"
        >
          I have my own problem →
        </Link>
      </div>
    </main>
  );
}
