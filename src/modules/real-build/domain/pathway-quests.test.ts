import { expect, it } from "vitest";
import { choiceSchema, validateChallenge } from "./build";
import { findCuratedStarter, isCuratedStarter } from "./builder-starters";
import {
  findPathwayQuest,
  pathwayNames,
  pathwayQuests,
  type PathwayId,
} from "./pathway-quests";

it("offers 30 distinct real quests with ten per pathway and no unlocks", () => {
  expect(pathwayQuests).toHaveLength(30);
  expect(new Set(pathwayQuests.map((quest) => quest.id)).size).toBe(30);
  expect(
    new Set(pathwayQuests.map((quest) => quest.challenge.title)).size,
  ).toBe(30);
  for (const pathway of Object.keys(pathwayNames) as PathwayId[]) {
    const quests = pathwayQuests.filter((quest) => quest.pathway === pathway);
    expect(
      [1, 2, 3].map(
        (level) => quests.filter((quest) => quest.level === level).length,
      ),
    ).toEqual([4, 3, 3]);
    expect(quests.every((quest) => quest.topic === "open")).toBe(true);
  }
});

it.each(pathwayQuests.map((quest) => ({ id: quest.id, quest })))(
  "validates the real-world action, privacy defaults and allowlist for $id",
  ({ id, quest }) => {
    const { topic, minutes, focus } = quest;
    expect(choiceSchema.safeParse({ topic, minutes, focus }).success).toBe(
      true,
    );
    expect(validateChallenge(quest.challenge)).toEqual(quest.challenge);
    expect(findCuratedStarter(id)).toEqual(quest);
    expect(isCuratedStarter(quest.challenge.title, "reviewed")).toBe(true);
    expect(isCuratedStarter(quest.challenge.title, "openai")).toBe(false);
    expect(quest.challenge.safety).toContain("opt in");
    expect(quest.challenge.safety).toContain("Do not spend");
  },
);

it("rejects arbitrary, legacy game, and cross-path ids", () => {
  expect(findPathwayQuest("constructor")).toBeNull();
  expect(findPathwayQuest("city")).toBeNull();
  expect(findPathwayQuest("leadership-check-first")).toBeNull();
});
