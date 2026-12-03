import { canRecordAttempt, draftSchema } from "./build";
import type { SavedNoteState } from "./next-move";

export function savedNoteState(input: unknown): SavedNoteState {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return "no-action-note";
  const draft = parsed.data;
  if (canRecordAttempt(draft)) return "ready";
  return draft.evidence.trim().length >= 20 ? "started" : "no-action-note";
}
