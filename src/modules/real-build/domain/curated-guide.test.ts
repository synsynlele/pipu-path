import { expect, it } from "vitest";
import { validateChallenge } from "./build";
import { findCuratedStarter } from "./builder-starters";
import { pathwayQuests } from "./pathway-quests";
import { displayedQuestGuide } from "./curated-guide";
import { curatedGuideCopy } from "./curated-guide-copy";
import { hasCompleteBuildRecipe, stageActions } from "./stage-actions";

const ids = [
  "finance",
  "leadership",
  "entrepreneurship",
  ...pathwayQuests.map((q) => q.id),
];
it("supplies reviewed hands-on wording for every current curated Quest", () => {
  expect(Object.keys(curatedGuideCopy).sort()).toEqual([...ids].sort());
});
it.each(ids)(
  "shows actionable safe guidance without mutating saved work: %s",
  (id) => {
    const quest = findCuratedStarter(id)!;
    const original = structuredClone(quest.challenge);
    const copy = displayedQuestGuide({
      challenge: quest.challenge,
      source: "reviewed",
      status: "active",
    });
    expect(copy.title).toBe(original.title);
    expect(copy.evidence).toBe(original.evidence);
    expect(copy.safety).toBe(original.safety);
    expect(quest.challenge).toEqual(original);
    expect(hasCompleteBuildRecipe(copy.steps)).toBe(true);
    expect(
      copy.steps.every((s) =>
        stageActions(s).every((action) => action.length <= 155),
      ),
    ).toBe(true);
    expect(validateChallenge(copy)).toEqual(copy);
  },
);
it("retains the actual instructions from saved history and unrelated or AI-generated quests", () => {
  const { challenge } = findCuratedStarter("leadership")!;
  expect(
    displayedQuestGuide({ challenge, source: "reviewed", status: "recorded" }),
  ).toBe(challenge);
  expect(
    displayedQuestGuide({ challenge, source: "reviewed", status: "archived" }),
  ).toBe(challenge);
  expect(
    displayedQuestGuide({ challenge, source: "openai", status: "active" }),
  ).toBe(challenge);
  const other = { ...challenge, title: "unrelated quest" };
  expect(
    displayedQuestGuide({
      challenge: other,
      source: "reviewed",
      status: "active",
    }),
  ).toBe(other);
});
it("spells out the round and what passing means in the original leadership quest", () => {
  const { challenge } = findCuratedStarter("leadership")!;
  const { steps } = displayedQuestGuide({
    challenge,
    source: "reviewed",
    status: "active",
  });
  expect(steps[1]).toMatch(/rather not speak/);
  expect(steps[2]).toMatch(/30 seconds/);
  expect(steps[2]).toMatch(/one person at a time/);
});
