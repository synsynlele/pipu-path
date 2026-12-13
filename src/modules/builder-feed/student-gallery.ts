import "server-only";
import { z } from "zod";
import { feedClient } from "./dal";

export const galleryNotice = "student-gallery-students-educators-v1";

export async function canViewStudentGallery() {
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_can_view", {});
  return !r.error && r.data === true;
}

export async function findStudentGallery(offset: number) {
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_list", {
    p_offset: offset,
  });
  const parsed = z.array(z.uuid()).max(9).safeParse(r.data);
  return !r.error && parsed.success
    ? { ids: parsed.data.slice(0, 8), more: parsed.data.length > 8 }
    : null;
}

const guardian = z.object({
  open: z.boolean(),
  requests: z.array(
    z.object({
      link: z.uuid(),
      state: z.enum([
        "pending",
        "approved",
        "withdrawn",
        "expired",
        "declined",
        "revoked",
      ]),
    }),
  ),
});
export async function loadGalleryGuardianState() {
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_guardian_state", {});
  const parsed = guardian.safeParse(r.data);
  return !r.error && parsed.success ? parsed.data : null;
}

const report = z.object({
  id: z.uuid(),
  draft: z.uuid(),
  reason: z.enum(["private_info", "unsafe", "other"]),
});
export async function loadStudentProjectReports() {
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_report_queue", {});
  const parsed = z.array(report).safeParse(r.data);
  return !r.error && parsed.success ? parsed.data : null;
}
