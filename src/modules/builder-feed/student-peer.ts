import "server-only";
import { z } from "zod";
import { feedClient } from "./dal";

const peerGrant = z.object({ id: z.uuid(), draft: z.uuid() });
const state = z.object({
  allowed: z.boolean(),
  received: z.array(peerGrant),
  pending: z.array(z.uuid()),
  outgoing: z.array(peerGrant.extend({ accepted: z.boolean() })),
});

export async function loadStudentPeerState() {
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_peer_state", {});
  const parsed = state.safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : null;
}

const reports = z.array(
  z.object({
    id: z.uuid(),
    draft: z.uuid(),
    reason: z.enum(["private_info", "unsafe", "other"]),
  }),
);

export async function loadStudentProjectReports() {
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_peer_report_queue", {});
  const parsed = reports.safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : null;
}
