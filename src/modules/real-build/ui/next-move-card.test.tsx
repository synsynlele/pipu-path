import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { NextMoveCard } from "./next-move-card";
import { guideStageKey } from "./use-guide-stage";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const steps = [
  "Look for the obstacle.",
  "Prepare a safe marker.",
  "Move the marker.",
  "Test the change.",
  "Improve one thing.",
];

it("returns a learner to the existing private guide using their device stage", () => {
  window.localStorage.setItem(guideStageKey("mine"), "3");
  window.localStorage.setItem(guideStageKey("other"), "4");
  render(
    <NextMoveCard
      id="mine"
      title="Help people find the tape"
      steps={steps}
      note="no-action-note"
    />,
  );
  expect(screen.getByText("Test the change.")).toBeVisible();
  expect(screen.queryByText("Improve one thing.")).toBeNull();
  expect(
    screen.getByRole("link", { name: /Continue my Quest/ }),
  ).toHaveAttribute("href", "/real-quests/mine#staged-quest-heading");
});
it("links to the note without passing the learner's actual notes to the card", () => {
  render(
    <NextMoveCard
      id="mine"
      title="Help people find the tape"
      steps={steps}
      note="started"
    />,
  );
  expect(screen.getByText("Finish your note when you’re ready")).toBeVisible();
  expect(
    screen.getByRole("link", { name: /Continue my Quest/ }),
  ).toHaveAttribute("href", "/real-quests/mine#reflection-heading");
});
