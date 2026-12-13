"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { feedEnabled } from "./contract";
import { feedClient } from "./dal";

const studentPath = "/builder-feed/student-access";
const reviewPath = "/builder-feed/guardian-review/on-device";

export async function submitOnDeviceGuardian(form: FormData) {
  const withdraw = form.get("choice") === "withdraw";
  const name = z
    .string()
    .trim()
    .min(2)
    .max(120)
    .safeParse(form.get("guardian-name"));
  if (
    !feedEnabled() ||
    (!withdraw && (!name.success || form.get("notice") !== "on"))
  )
    redirect(studentPath + "?guardian=not-saved");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_on_device_guardian_request", {
    p_name: name.success && !withdraw ? name.data : null,
    p_notice: "guardian-on-device-student-feed-v1",
    p_withdraw: withdraw,
  });
  redirect(
    studentPath +
      (result.data === true && !result.error
        ? "?guardian=saved"
        : "?guardian=not-saved"),
  );
}

export async function reviewOnDeviceGuardian(form: FormData) {
  const request = z.uuid().safeParse(form.get("request"));
  const choice = z
    .enum(["approve", "decline", "revoke"])
    .safeParse(form.get("choice"));
  if (!feedEnabled() || !request.success || !choice.success)
    redirect(reviewPath + "?result=not-saved");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_on_device_guardian_review", {
    p_request: request.data,
    p_choice: choice.data,
    p_verified: form.get("verified") === "on",
  });
  redirect(
    reviewPath +
      (result.data === true && !result.error
        ? "?result=saved"
        : "?result=not-saved"),
  );
}
