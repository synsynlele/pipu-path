import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuthenticatedIdentity } from "@/modules/identity/infrastructure/identity-dal";
import { BuildHero } from "./build-hero";
import { canTryFinanceStarter } from "../domain/finance-starter";
import {
  practiceStarters,
  type PracticeStarterId,
} from "../domain/builder-starters";
import { BuilderStarterExperience } from "./builder-starter-experience";

export async function BuilderStarterPage({
  kind,
}: {
  kind: PracticeStarterId;
}) {
  const { profile } = await requireAuthenticatedIdentity();
  if (!canTryFinanceStarter(profile?.age_band)) notFound();
  const starter = practiceStarters[kind];
  return (
    <main id="main-content">
      <BuildHero
        eyebrow={starter.label.toUpperCase()}
        title={starter.heading}
        description={starter.invitation}
      />
      <div className="journey-body">
        <Link
          href="/real-quests"
          className="mt-4 inline-block py-3 text-sm font-bold"
        >
          ← Real Quests
        </Link>
        <BuilderStarterExperience kind={kind} />
      </div>
    </main>
  );
}
