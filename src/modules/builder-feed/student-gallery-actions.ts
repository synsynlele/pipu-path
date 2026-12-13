"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { feedClient } from "./dal";
import { galleryNotice } from "./student-gallery";

const projects = "/builder-feed/projects";
const feed = "/builder-feed";

export async function shareStudentProject(form: FormData) {
  const input = z
    .object({ draft: z.uuid(), choice: z.enum(["share", "private"]) })
    .safeParse({
      draft: form.get("draft"),
      choice: form.get("choice"),
    });
  if (
    !input.success ||
    (input.data.choice === "share" && form.get("confirm") !== "on")
  )
    redirect(projects + "?result=gallery_failed");
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_share", {
    p_draft: input.data.draft,
    p_enabled: input.data.choice === "share",
  });
  redirect(
    projects +
      (r.error || r.data !== true
        ? "?result=gallery_failed"
        : input.data.choice === "share"
          ? "?result=shared"
          : "?result=private"),
  );
}

export async function reportStudentProject(form: FormData) {
  const input = z
    .object({
      draft: z.uuid(),
      reason: z.enum(["private_info", "unsafe", "other"]),
    })
    .safeParse({
      draft: form.get("draft"),
      reason: form.get("reason"),
    });
  if (!input.success) redirect(feed + "?studentReport=failed");
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_report", {
    p_draft: input.data.draft,
    p_reason: input.data.reason,
  });
  redirect(
    feed +
      (r.error || r.data !== true
        ? "?studentReport=failed"
        : "?studentReport=reported"),
  );
}

export async function reviewStudentProject(form: FormData) {
  const input = z
    .object({ report: z.uuid(), decision: z.enum(["hide", "dismiss"]) })
    .safeParse({
      report: form.get("report"),
      decision: form.get("decision"),
    });
  const page = "/builder-feed/moderation";
  if (!input.success) redirect(page + "?student=failed");
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_review", {
    p_report: input.data.report,
    p_decision: input.data.decision,
  });
  redirect(
    page +
      (r.error || r.data !== true ? "?student=failed" : "?student=reviewed"),
  );
}

export async function requestStudentGallery(form: FormData) {
  const input = z
    .object({ link: z.uuid(), choice: z.enum(["request", "withdraw"]) })
    .safeParse({
      link: form.get("link"),
      choice: form.get("choice"),
    });
  if (
    !input.success ||
    (input.data.choice === "request" && form.get("acknowledge") !== "on")
  )
    redirect("/guardian?gallery=failed");
  const { rpc } = await feedClient();
  const r = await rpc("builder_feed_student_gallery_guardian_request", {
    p_link: input.data.link,
    p_action: input.data.choice,
    p_notice: input.data.choice === "request" ? galleryNotice : null,
  });
  redirect(
    "/guardian?gallery=" +
      (r.error || r.data !== true
        ? "failed"
        : input.data.choice === "request"
          ? "requested"
          : "withdrawn"),
  );
}
