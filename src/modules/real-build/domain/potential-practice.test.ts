import { expect, it } from "vitest";
import { emptyDraft, type SavedBuild } from "./build";
import { pathwayQuests } from "./pathway-quests";
import { questPracticeArea, recentPractice } from "./potential-practice";

const quest = pathwayQuests[0];
function attempt(overrides: Partial<SavedBuild> = {}): SavedBuild {
  return {
    id: "first",
    user_id: "owner",
    template_id: "template",
    previous_attempt_id: null,
    topic: quest.topic,
    focus: quest.focus,
    challenge: quest.challenge,
    minutes: quest.minutes,
    difficulty: quest.difficulty,
    source: "reviewed",
    status: "recorded",
    image_path: null,
    version: 1,
    created_at: "2026-12-21",
    recorded_at: "2026-12-22",
    draft: {
      evidence: "I reused a folder for my daily work.",
      reflection: "I learned where supplies can be reused.",
      nextChange: "Try a clearer label next time.",
      link: "",
      outcome: "not_yet",
    },
    ...overrides,
  };
}

it("keeps all 30 reviewed Quests and identifies their explicit practice area", () => {
  expect(pathwayQuests).toHaveLength(30);
  for (const item of pathwayQuests) {
    expect(
      questPracticeArea(
        attempt({
          challenge: item.challenge,
          focus: item.focus,
          topic: item.topic,
        }),
      ),
    ).toBe(item.pathway);
  }
});
it("counts honest failed attempts, not active, archived, incomplete or duplicate records", () => {
  const a = attempt();
  const summary = recentPractice([
    a,
    a,
    attempt({ id: "active", status: "active" }),
    attempt({ id: "archive", status: "archived" }),
    attempt({ id: "incomplete", draft: emptyDraft }),
  ]);
  expect(summary.recorded).toBe(1);
  expect(summary.groups[0]).toEqual({
    area: "finance",
    count: 1,
    recentId: "first",
    improvementAttempts: 0,
  });
});
it("does not infer a pathway from an AI-generated matching title or merely a matching title", () => {
  expect(questPracticeArea(attempt({ source: "openai" }))).toBe(
    "problem-solving",
  );
  expect(questPracticeArea(attempt({ focus: "A different goal" }))).toBe(
    "problem-solving",
  );
});
it("keeps reviewed pathway lineage for an owned recorded continuation but not a foreign parent", () => {
  const parent = attempt();
  const next = attempt({
    id: "next",
    previous_attempt_id: parent.id,
    source: "openai",
    challenge: { ...quest.challenge, title: "Refine the tested version" },
  });
  expect(questPracticeArea(next, [parent])).toBe("finance");
  expect(recentPractice([next, parent]).groups[0]).toEqual({
    area: "finance",
    count: 2,
    recentId: "next",
    improvementAttempts: 1,
  });
  expect(questPracticeArea(next, [{ ...parent, user_id: "other" }])).toBe(
    "problem-solving",
  );
});
