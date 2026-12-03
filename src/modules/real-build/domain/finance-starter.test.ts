import { expect, it } from "vitest";
import {
  choiceSchema,
  isRetiredPaperworkChallenge,
  validateChallenge,
} from "./build";
import {
  canTryFinanceStarter,
  clubBudgetLeft,
  clubPlans,
  financeStarter,
  isFinanceStarter,
} from "./finance-starter";

it("uses two distinct, valid imaginary budgets", () => {
  expect(clubPlans.map(clubBudgetLeft)).toEqual([0, 250]);
  expect(
    clubPlans.every((plan) =>
      plan.items.some((item) => item.title === "Water"),
    ),
  ).toBe(true);
});
it("uses one canonical practical, no-spend starter rather than saving the simulation", () => {
  const { topic, minutes, focus, challenge } = financeStarter;
  expect(choiceSchema.parse({ topic, minutes, focus })).toBeDefined();
  expect(validateChallenge(challenge)).toEqual(challenge);
  expect(isRetiredPaperworkChallenge(challenge)).toBe(false);
  expect(isFinanceStarter(challenge.title, "reviewed")).toBe(true);
  expect(isFinanceStarter(challenge.title, "openai")).toBe(false);
});
it("requires a recognized age band and never takes age from a button", () => {
  expect(canTryFinanceStarter("under_13")).toBe(true);
  expect(canTryFinanceStarter("13_15")).toBe(true);
  expect(canTryFinanceStarter("25_plus")).toBe(true);
  expect(canTryFinanceStarter(null)).toBe(false);
  expect(canTryFinanceStarter("unknown")).toBe(false);
});
