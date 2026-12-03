import { expect, it } from "vitest";
import { emptyDraft } from "./build";
import { nextMove, parseGuideStage } from "./next-move";
import { savedNoteState } from "./next-move-note";

const steps = [
  "Notice what gets in the way.",
  "Find safe materials.",
  "Put the cue up.",
  "Try the route.",
  "Revise what confused you.",
];

it("uses a known guide stage but describes it as viewed, not completed", () => {
  expect(nextMove(steps, 3, "no-action-note")).toEqual({
    label: "Last guide step on this device: Test",
    instruction: "Try the route.",
    anchor: "staged-quest-heading",
  });
});
it("falls back to the first step with invalid storage or an empty draft", () => {
  for (const value of [null, -1, 5, "January", 2.2])
    expect(parseGuideStage(value)).toBe(0);
  expect(nextMove(steps, 99, savedNoteState(emptyDraft)).instruction).toBe(
    steps[0],
  );
  expect(savedNoteState(null)).toBe("no-action-note");
  expect(nextMove([], 0, "no-action-note").instruction).toMatch(
    /Open the guide/,
  );
});
it("offers the missing reflection when a saved action note is started", () => {
  const state = savedNoteState({
    ...emptyDraft,
    evidence: "We used a new sign to find the tape.",
  });
  expect(nextMove(steps, 0, state).anchor).toBe("reflection-heading");
});
it("reviews an existing note without implying verified progress", () => {
  const state = savedNoteState({
    ...emptyDraft,
    evidence: "We tried the new sign on the shelf.",
    reflection: "One label was too far away.",
    nextChange: "Move the label lower.",
    outcome: "partly",
  });
  expect(nextMove(steps, 0, state)).toMatchObject({
    label: "Your note is ready to review",
    anchor: "evidence-heading",
  });
});
it("never sends an obsolete quest back to the old instructions", () => {
  expect(nextMove(steps, 2, "ready", true)).toMatchObject({
    label: "This older Quest is no longer offered",
    anchor: "evidence-heading",
  });
});
