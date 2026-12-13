import "server-only";
import { z } from "zod";
import { feedClient } from "./dal";

export const youthViewingNoticeVersion = "reviewed-feed-viewing-v1";
const intake = z.object({
  open: z.boolean(),
  requests: z.array(
    z.object({
      link: z.uuid(),
      state: z.enum(["pending", "approved", "withdrawn", "expired", "closed"]),
    }),
  ),
});
export async function loadYouthIntake() {
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_youth_intake_status", {});
  const parsed = intake.safeParse(result.data);
  return !result.error && parsed.success ? parsed.data : null;
}
