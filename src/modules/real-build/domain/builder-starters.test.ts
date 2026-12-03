import { expect, it } from "vitest";
import {
  choiceSchema,
  isRetiredPaperworkChallenge,
  validateChallenge,
} from "./build";
import {
  findCuratedStarter,
  isCuratedStarter,
  practiceStarters,
} from "./builder-starters";

it("registers exactly three independent starters with a validated real action", () => {
  const ids = ["finance", "leadership", "entrepreneurship"] as const;
  const all = ids.map((id) => findCuratedStarter(id)!);
  expect(new Set(all.map((item) => item.challenge.title)).size).toBe(3);
  for (const { challenge, topic, minutes, focus } of all) {
    expect(choiceSchema.parse({ topic, minutes, focus })).toBeDefined();
    expect(validateChallenge(challenge)).toEqual(challenge);
    expect(isRetiredPaperworkChallenge(challenge)).toBe(false);
    expect(isCuratedStarter(challenge.title, "reviewed")).toBe(true);
    expect(isCuratedStarter(challenge.title, "openai")).toBe(false);
  }
  expect(findCuratedStarter("constructor")).toBeNull();
  expect(findCuratedStarter("city")).toBeNull();
});

it("gives a meaningful trade-off for each answer and makes participation voluntary", () => {
  expect(practiceStarters.leadership.challenge.safety).toMatch(/opt in/);
  expect(practiceStarters.entrepreneurship.challenge.safety).toMatch(
    /Do not spend, sell/,
  );
  for (const starter of Object.values(practiceStarters)) {
    expect(starter.practice.choices).toHaveLength(2);
    expect(
      new Set(starter.practice.choices.map((opt) => opt.result)).size,
    ).toBe(2);
    expect(
      new Set(starter.practice.choices.map((opt) => opt.tradeOff)).size,
    ).toBe(2);
  }
});
