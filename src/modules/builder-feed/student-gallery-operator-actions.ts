"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { feedClient } from "./dal";
import { participantNotice } from "./student-gallery-operator";

export async function requestParticipantAccess(form: FormData) {
  const choice = z.enum(["request", "withdraw"]).safeParse(form.get("choice"));
  if (
    !choice.success ||
    (choice.data === "request" && form.get("acknowledge") !== "on")
  )
    redirect("/builder-feed/participant?result=failed");
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_participant_request", {
    p_action: choice.data,
    p_notice: choice.data === "request" ? participantNotice : null,
  });
  redirect(
    "/builder-feed/participant?result=" +
      (r.error || r.data !== true
        ? "failed"
        : choice.data === "request"
          ? "requested"
          : "withdrawn"),
  );
}

export async function decideStudentWorkAccess(form: FormData) {
  const path = "/builder-feed/guardian-review";
  const data = z
    .object({
      kind: z.enum(["guardian", "participant"]),
      request: z.uuid(),
      choice: z.enum(["approve", "decline", "revoke"]),
    })
    .safeParse({
      kind: form.get("kind"),
      request: form.get("request"),
      choice: form.get("choice"),
    });
  if (!data.success) redirect(path + "?result=failed");
  const days = z.enum(["30", "90", "180", "365"]).safeParse(form.get("days"));
  const verified = form.get("verified") === "on";
  if (data.data.choice === "approve" && (!days.success || !verified))
    redirect(path + "?result=failed");
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_operator_decide", {
    p_kind: data.data.kind,
    p_request: data.data.request,
    p_choice: data.data.choice,
    p_days:
      data.data.choice === "approve" && days.success ? Number(days.data) : null,
    p_verified: data.data.choice === "approve" && verified,
  });
  redirect(
    path + "?result=" + (r.error || r.data !== true ? "failed" : "recorded"),
  );
}
