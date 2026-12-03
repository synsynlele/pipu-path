import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuthenticatedIdentity } from "@/modules/identity/infrastructure/identity-dal";
import { BuildHero } from "@/modules/real-build/ui/build-hero";
import { canTryFinanceStarter } from "@/modules/real-build/domain/finance-starter";
import { FinanceStarterExperience } from "@/modules/real-build/ui/finance-starter-experience";

export const metadata: Metadata = {
  title: "Financial Intelligence · PipuPath",
  robots: { index: false, follow: false },
};
export default async function FinancePage() {
  const { profile } = await requireAuthenticatedIdentity();
  if (!canTryFinanceStarter(profile?.age_band)) notFound();
  return (
    <main id="main-content">
      <BuildHero
        eyebrow="FINANCIAL INTELLIGENCE"
        title="Make more of what you have"
        description="One money choice to practise. One no-spend challenge to try in real life."
      />
      <div className="journey-body">
        <Link
          href="/real-quests"
          className="mt-4 inline-block py-3 text-sm font-bold"
        >
          ← Real Quests
        </Link>
        <FinanceStarterExperience />
      </div>
    </main>
  );
}
