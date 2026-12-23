import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RealQuestProjectForm } from "./real-quest-project-form";
vi.mock("../application/project-actions", () => ({
  createBuilderProjectAction: vi.fn(),
}));
afterEach(cleanup);
it("uses the owned Real Quest and three meaningful project milestones, preserving the original attempt", () => {
  const { container } = render(
    <RealQuestProjectForm
      source={{
        id: "owned",
        kind: "real",
        title: "Make the shared shelves easier to use",
        realWorldOutcome: "Help familiar people find shared materials",
        completedAt: "2026-12-22",
        evidenceText: "private",
        learned: "private",
      }}
      today="2026-12-23"
      maximumDate="2027-12-23"
      suggestedDate="2026-12-30"
    />,
  );
  expect(
    screen.getByRole("link", { name: /Make the shared shelves/ }),
  ).toHaveAttribute("href", "/real-quests/owned#evidence-heading");
  expect(container.querySelector("[name=sourceQuestId]")).toHaveValue(
    "real:owned",
  );
  expect(screen.getByText("1. Make a useful first version")).toBeVisible();
  expect(screen.getByText("2. Test and improve it")).toBeVisible();
  expect(screen.getByText("3. Put it to use")).toBeVisible();
  expect(screen.queryByText("private", { exact: true })).toBeNull();
});
