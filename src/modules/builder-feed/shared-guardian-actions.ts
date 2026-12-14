"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { feedEnabled } from "./contract";
import { feedClient } from "./dal";

const onboarding = "/onboarding/guardian?feed=1";
const review = "/builder-feed/guardian-review/on-device?scope=shared";

export async function requestSharedGuardianAccess(form: FormData) {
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
    redirect(onboarding + "&result=failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_request_shared_guardian", {
    p_name: !withdraw && name.success ? name.data : null,
    p_notice: "shared-feed-guardian-v1",
    p_public: !withdraw && form.get("public-posts") === "on",
    p_withdraw: withdraw,
  });
  redirect(
    onboarding +
      (result.data === true && !result.error
        ? "&result=saved"
        : "&result=failed"),
  );
}

export async function reviewSharedGuardianAccess(form: FormData) {
  const input = z
    .object({
      request: z.uuid(),
      choice: z.enum(["approve", "decline", "revoke"]),
    })
    .safeParse(Object.fromEntries(form));
  if (!feedEnabled() || !input.success) redirect(review + "&result=failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_review_shared_guardian", {
    p_request: input.data.request,
    p_choice: input.data.choice,
    p_verified: form.get("verified") === "on",
  });
  const view = input.data.choice === "revoke" ? "&state=approved" : "";
  redirect(
    review +
      view +
      (result.data === true && !result.error
        ? "&result=saved"
        : "&result=failed"),
  );
}
