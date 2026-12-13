import "server-only";
import { z } from "zod";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";
import { feedClient } from "./dal";

export const privateClipBucket = "student-project-clips";
export const studentClipObject = z
  .string()
  .regex(
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,
  );
export async function purgeOwnedStudentClip(draft: string | null) {
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_clip_begin_remove", {
    p_draft: draft,
  });
  const paths = z.array(studentClipObject).max(20).safeParse(result.data);
  if (result.error || !paths.success) return false;
  if (!paths.data.length) return true;
  const owner = paths.data[0].split("/")[0];
  if (
    paths.data.some(
      (path) =>
        !path.startsWith(owner + "/") ||
        (draft !== null && path !== owner + "/" + draft),
    )
  )
    return false;

  const service = createServiceRoleSupabaseClient();
  const removed = await service.storage
    .from(privateClipBucket)
    .remove(paths.data);
  if (removed.error) return false;
  const serviceRpc = service.rpc.bind(service) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  const finalized = await serviceRpc(
    "builder_feed_student_clip_finalize_remove",
    {
      p_draft: draft,
      p_owner: owner,
    },
  );
  return !finalized.error && finalized.data === true;
}
