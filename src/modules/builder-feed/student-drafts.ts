import "server-only";
import { z } from "zod";
import { feedClient } from "./dal";

export const studentDraftNotice = "student-private-drafts-v1";
const uuid = z.uuid();
const guardianState = z.object({
  open: z.boolean(),
  requests: z.array(
    z.object({
      link: uuid,
      state: z.enum(["pending", "approved", "withdrawn", "expired"]),
    }),
  ),
});
const draftState = z.object({
  allowed: z.boolean(),
  clips_allowed: z.boolean().optional(),
  quick_clips_allowed: z.boolean().optional(),
  gallery_allowed: z.boolean().optional(),
  has_saved: z.boolean(),
  drafts: z.array(
    z.object({
      id: uuid,
      title: z.string(),
      tried: z.string(),
      changed: z.string(),
      has_clip: z.boolean().optional(),
      clip_held: z.boolean().optional(),
      gallery_shared: z.boolean().optional(),
      clip_removal_pending: z.boolean().optional(),
    }),
  ),
});

export async function loadStudentDrafts(includeDrafts = true) {
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_student_mine", {
    p_include_drafts: includeDrafts,
  });
  const parsed = draftState.safeParse(response.data);
  return !response.error && parsed.success ? parsed.data : null;
}

export async function loadStudentDraftGuardian() {
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_student_guardian_state", {});
  const parsed = guardianState.safeParse(response.data);
  return !response.error && parsed.success ? parsed.data : null;
}
