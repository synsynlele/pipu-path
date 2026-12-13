import "server-only";
import { z } from "zod";
import { feedClient } from "./dal";

export async function getAdultBuildCheck(builder: string) {
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_adult_build_check", {
    p_builder: builder,
  });
  return response.error
    ? null
    : (z
        .enum(["ready", "pending", "approved", "declined", "withdrawn"])
        .safeParse(response.data).data ?? null);
}

export async function getAdultBuildReviewQueue(
  approved: boolean,
  offset: number,
) {
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_adult_build_check_queue", {
    p_approved: approved,
    p_offset: offset,
  });
  const parsed = z
    .array(
      z.object({
        builder: z.uuid(),
        post: z.uuid(),
        title: z.string(),
        handle: z.string(),
      }),
    )
    .max(21)
    .safeParse(response.data);
  return !response.error && parsed.success
    ? { rows: parsed.data.slice(0, 20), more: parsed.data.length > 20 }
    : null;
}
