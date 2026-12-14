"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { feedClient } from "@/modules/builder-feed/dal";

export async function changePlatformUser(form: FormData) {
  const id = z.uuid().safeParse(form.get("user"));
  const action = z
    .enum(["suspend", "remove", "reactivate"])
    .safeParse(form.get("action"));
  if (!id.success || !action.success) redirect("/admin/users?result=failed");
  const { rpc } = await feedClient();
  const result = await rpc("mission_control_change_user", {
    p_user: id.data,
    p_action: action.data,
  });
  redirect(
    result.error || result.data !== true
      ? "/admin/users?result=failed"
      : "/admin/users?result=saved",
  );
}
