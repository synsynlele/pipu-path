"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { feedClient } from "./dal";
import { youthViewingNoticeVersion } from "./youth-intake";

export async function updateYouthViewingRequest(form: FormData) {
  const link = z.uuid().safeParse(form.get("link"));
  const action = z.enum(["request", "withdraw"]).safeParse(form.get("action"));
  if (
    !link.success ||
    !action.success ||
    (action.data === "request" && form.get("acceptance") !== "on")
  )
    redirect("/guardian?viewing=failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_youth_intake", {
    p_link: link.data,
    p_action: action.data,
    p_notice_version:
      action.data === "request" ? youthViewingNoticeVersion : null,
  });
  if (result.error || result.data !== true)
    redirect("/guardian?viewing=failed");
  revalidatePath("/guardian");
  revalidatePath("/builder-feed");
  redirect(
    action.data === "withdraw"
      ? "/guardian?viewing=withdrawn"
      : "/guardian?viewing=requested",
  );
}
