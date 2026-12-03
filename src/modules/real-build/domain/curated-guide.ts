import { findCuratedStarter } from "./builder-starters";
import { curatedGuideCopy } from "./curated-guide-copy";
import type { SavedBuild } from "./build";

type GuideSource = Pick<SavedBuild, "challenge" | "source" | "status">;

const guideByTitle = new Map(
  Object.entries(curatedGuideCopy).flatMap(([id, steps]) => {
    const starter = findCuratedStarter(id);
    return starter ? ([[starter.challenge.title, steps]] as const) : [];
  }),
);

/** Read-only wording update. It does not replace a learner's stored challenge or evidence. */
export function displayedQuestGuide({
  challenge,
  source,
  status,
}: GuideSource) {
  if (source !== "reviewed" || status !== "active") return challenge;
  const steps = guideByTitle.get(challenge.title);
  if (!steps) return challenge;
  return {
    ...challenge,
    steps: steps.map((line) => line.split("|").join("\n")),
  };
}
