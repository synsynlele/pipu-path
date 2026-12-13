import "server-only";
import { z } from "zod";
import { feedClient } from "./dal";

export const participantNotice = "student-feed-adult-participant-v2";
const identityState = z.enum([
  "not_requested",
  "pending",
  "approved",
  "declined",
  "expired",
  "revoked",
  "withdrawn",
]);
const participantState = z.object({ open: z.boolean(), status: identityState });

export async function getParticipantAccess() {
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_participant_state", {});
  const parsed = participantState.safeParse(r.data);
  return !r.error && parsed.success ? parsed.data : null;
}

const entry = z.object({
  id: z.uuid(),
  kind: z.enum(["guardian", "participant"]),
  requester: z.string().nullable(),
  student: z.string().nullable(),
  state: z.enum(["pending", "approved"]),
  expires: z.string().nullable(),
});

export async function loadStudentOperatorQueue(
  state: "pending" | "approved",
  offset: number,
) {
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_operator_queue", {
    p_state: state,
    p_offset: offset,
  });
  const parsed = z.array(entry).max(21).safeParse(r.data);
  return !r.error && parsed.success
    ? { entries: parsed.data.slice(0, 20), more: parsed.data.length > 20 }
    : null;
}

export async function canOperateStudentWork() {
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_can_operate", {});
  return !r.error && r.data === true;
}
