import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { emptyDraft, type BuildChallenge } from "../domain/build";
import { QuestChangeCard } from "./change-card";

afterEach(cleanup);

const challenge: BuildChallenge = {
  title: "Help someone find the tape",
  outcome: "The shared supplies are easier to find.",
  evidence: "Write a short note.",
  materials: [],
  safety: "Ask before moving things.",
  steps: [],
};

it("shows private notes as recorded, even when a try did not work yet", () => {
  render(
    <QuestChangeCard
      attempt={{
        id: "my-attempt",
        challenge,
        draft: {
          evidence: "I moved the tape. Nobody found it.",
          reflection: "I picked a shelf nobody checks.",
          nextChange: "Try the drawer beside the scissors.",
          link: "https://example.com/private-evidence",
          outcome: "not_yet",
        },
      }}
    />,
  );
  expect(screen.getByRole("heading", { name: "What changed?" })).toBeVisible();
  expect(screen.getByText("You marked: It didn’t work yet")).toBeVisible();
  expect(screen.getByText("I moved the tape. Nobody found it.")).toBeVisible();
  expect(screen.getByText("I picked a shelf nobody checks.")).toBeVisible();
  expect(screen.getByText("Try the drawer beside the scissors.")).toBeVisible();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(
    screen.getByRole("link", { name: "Review my attempt →" }),
  ).toHaveAttribute("href", "/real-quests/my-attempt#evidence-heading");
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

it("does not invent missing old notes or a result", () => {
  render(
    <QuestChangeCard
      attempt={{
        id: "older",
        challenge,
        draft: { ...emptyDraft, evidence: " " },
      }}
    />,
  );
  expect(screen.queryByText(/you marked:/i)).not.toBeInTheDocument();
  expect(screen.queryByText("What I tried and saw")).not.toBeInTheDocument();
  expect(screen.getByRole("link")).toBeVisible();
});

it("keeps mobile previews short without exposing photos or opening links", () => {
  const longNote = "🌱".repeat(140);
  render(
    <QuestChangeCard
      attempt={{
        id: "long",
        challenge,
        draft: { ...emptyDraft, evidence: longNote },
      }}
    />,
  );
  expect(screen.getByText(`${"🌱".repeat(109)}…`)).toBeVisible();
  expect(screen.queryByText(longNote)).not.toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
