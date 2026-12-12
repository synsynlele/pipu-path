"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { feedClient } from "./dal";
import { feedEnabled } from "./contract";

export async function sendPreviewFeedback(id: string, choice: string) {
  if (
    !feedEnabled() ||
    !z.uuid().safeParse(id).success ||
    !z.enum(["inspired", "unclear", "report"]).safeParse(choice).success
  )
    return false;
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_preview_feedback", {
    p_clip: id,
    p_choice: choice,
  });
  return !response.error && response.data === true;
}
export async function hideReportedPreview(id: string) {
  if (!feedEnabled() || !z.uuid().safeParse(id).success) return false;
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_preview_hide", { p_clip: id });
  if (response.error || response.data !== true) return false;
  revalidatePath("/builder-feed");
  revalidatePath("/builder-feed/moderation");
  return true;
}
