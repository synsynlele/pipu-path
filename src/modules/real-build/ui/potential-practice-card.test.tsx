import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { pathwayQuests } from "../domain/pathway-quests";
import type { SavedBuild } from "../domain/build";
import { PotentialPracticeCard } from "./potential-practice-card";
afterEach(cleanup);

it("explains the empty state without inventing progress", () => {
  render(<PotentialPracticeCard attempts={[]} />);
  expect(screen.getByText(/Your first recorded Quest/)).toBeVisible();
  expect(screen.queryByText(/recorded attempt$/)).toBeNull();
  expect(screen.getByText(/not a skill certificate/)).toBeVisible();
});
it("links actual recorded practice, even after a failed test, without exposing private notes in the summary", () => {
  const q = pathwayQuests[0];
  const row: SavedBuild = {
    id: "first",
    user_id: "owner",
    template_id: "template",
    previous_attempt_id: null,
    topic: q.topic,
    focus: q.focus,
    challenge: q.challenge,
    minutes: q.minutes,
    difficulty: q.difficulty,
    source: "reviewed",
    status: "recorded",
    image_path: null,
    version: 1,
    created_at: "2026-12-21",
    recorded_at: "2026-12-22",
    draft: {
      evidence: "Private evidence about the real test.",
      reflection: "The test taught me what to change.",
      nextChange: "Try a different version next time.",
      link: "",
      outcome: "not_yet",
    },
  };
  render(<PotentialPracticeCard attempts={[row]} />);
  expect(
    screen.getByRole("heading", { name: "Financial Intelligence" }),
  ).toBeVisible();
  expect(screen.getByText("1 recorded attempt")).toBeVisible();
  expect(
    screen.getByRole("link", { name: "See my recorded work →" }),
  ).toHaveAttribute("href", "/real-quests/first#evidence-heading");
  expect(screen.queryByText(row.draft.evidence)).toBeNull();
});
