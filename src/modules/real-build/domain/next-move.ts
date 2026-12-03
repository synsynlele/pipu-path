import { stageActions } from "./stage-actions";

export const guideStageNames = [
  "Understand",
  "Prepare",
  "Build",
  "Test",
  "Improve",
] as const;

export function parseGuideStage(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return 0;
  const index = Number(value);
  return Number.isInteger(index) && index >= 0 && index < guideStageNames.length
    ? index
    : 0;
}

export type SavedNoteState = "ready" | "started" | "no-action-note";

export function nextMove(
  steps: string[] | undefined,
  stage: number,
  note: SavedNoteState,
  needsReplacement = false,
) {
  if (needsReplacement)
    return {
      label: "This older Quest is no longer offered",
      instruction:
        "Your notes are safe. Open the Quest to set it aside and choose a hands-on challenge.",
      anchor: "evidence-heading",
    };
  if (note === "ready")
    return {
      label: "Your note is ready to review",
      instruction:
        "Check what you tried, what happened and what you’d change. Then record your attempt if you’re ready.",
      anchor: "evidence-heading",
    };
  if (note === "started")
    return {
      label: "Finish your note when you’re ready",
      instruction:
        "You’ve saved what you tried. Add what happened and one thing you’d change next time.",
      anchor: "reflection-heading",
    };
  const selection = parseGuideStage(stage);
  const step = steps?.[selection];
  const instruction =
    typeof step === "string" ? stageActions(step)[0]?.trim() : undefined;
  return {
    label:
      selection === 0
        ? "Your first move"
        : `Last guide step on this device: ${guideStageNames[selection]}`,
    instruction:
      instruction ||
      "Open the guide and pick one small action you can safely try.",
    anchor: "staged-quest-heading",
  };
}
