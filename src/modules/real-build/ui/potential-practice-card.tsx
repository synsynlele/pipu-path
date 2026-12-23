import Link from "next/link";
import type { SavedBuild } from "../domain/build";
import { practiceAreas, recentPractice } from "../domain/potential-practice";

export function PotentialPracticeCard({
  attempts,
}: {
  attempts: readonly SavedBuild[];
}) {
  const practice = recentPractice(attempts);
  return (
    <section
      className="build-card mt-6"
      aria-labelledby="my-potential-practice"
    >
      <p className="text-xs font-bold text-[#5b3dd4]">MY POTENTIAL · PRIVATE</p>
      <h2 id="my-potential-practice" className="mt-2 text-xl font-extrabold">
        What I’m developing
      </h2>
      <p className="mt-2 text-sm leading-6">
        Your real-world practice grows as you try, reflect and improve. This
        summary covers up to 30 recent saved attempts and is not a skill
        certificate.
      </p>
      {practice.recorded ? (
        <ul className="mt-4 space-y-3">
          {practice.groups.map((group) => (
            <li
              key={group.area}
              className="rounded-xl border border-[#dbe5f6] p-3"
            >
              <h3 className="font-bold">{practiceAreas[group.area].label}</h3>
              <p className="mt-1 text-sm">
                {group.count} recorded{" "}
                {group.count === 1 ? "attempt" : "attempts"}
                {group.improvementAttempts
                  ? ` · ${group.improvementAttempts} follow-up ${group.improvementAttempts === 1 ? "test" : "tests"}`
                  : ""}
              </p>
              <Link
                href={`/real-quests/${group.recentId}#evidence-heading`}
                className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold"
              >
                See my recorded work →
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm">
          Your first recorded Quest will appear here, even when your first
          attempt does not work.
        </p>
      )}
      <Link
        href="/real-quests"
        className="mt-3 inline-flex min-h-11 items-center text-sm font-bold"
      >
        Continue building →
      </Link>
    </section>
  );
}
