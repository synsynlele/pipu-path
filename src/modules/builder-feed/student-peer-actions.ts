"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { feedClient } from "./dal";

const projectPath = "/builder-feed/projects";

export async function generateStudentPeerCode(previous: {
  code: string | null;
  error: boolean;
}) {
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_peer_code", {});
  const code = z.uuid().safeParse(result.data);
  return !result.error && code.success
    ? { code: code.data, error: false }
    : { ...previous, code: null, error: true };
}

export async function shareStudentProject(form: FormData) {
  const input = z
    .object({ draft: z.uuid(), code: z.string().trim().pipe(z.uuid()) })
    .safeParse({ draft: form.get("draft"), code: form.get("code") });
  if (!input.success) redirect(projectPath + "?result=peer_failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_peer_share", {
    p_draft: input.data.draft,
    p_code: input.data.code,
  });
  redirect(
    projectPath +
      (result.error || result.data !== true
        ? "?result=peer_failed"
        : "?result=shared"),
  );
}

export async function updateStudentPeerGrant(form: FormData) {
  const input = z
    .object({ grant: z.uuid(), choice: z.enum(["accept", "revoke"]) })
    .safeParse({ grant: form.get("grant"), choice: form.get("choice") });
  if (!input.success) redirect(projectPath + "?result=peer_failed");
  const accepted = input.data.choice === "accept";
  const { rpc } = await feedClient();
  const result = await rpc(
    accepted
      ? "builder_feed_student_peer_accept"
      : "builder_feed_student_peer_revoke",
    { p_grant: input.data.grant },
  );
  redirect(
    projectPath +
      (result.error || result.data !== true
        ? "?result=peer_failed"
        : accepted
          ? "?result=peer_accepted"
          : "?result=peer_revoked"),
  );
}

export async function reportStudentProject(form: FormData) {
  const input = z
    .object({
      draft: z.uuid(),
      reason: z.enum(["private_info", "unsafe", "other"]),
    })
    .safeParse({ draft: form.get("draft"), reason: form.get("reason") });
  if (!input.success) redirect(projectPath + "?result=peer_failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_peer_report", {
    p_draft: input.data.draft,
    p_reason: input.data.reason,
  });
  redirect(
    projectPath +
      (result.error || result.data !== true
        ? "?result=peer_failed"
        : "?result=peer_reported"),
  );
}

export async function reviewStudentProject(form: FormData) {
  const input = z
    .object({ report: z.uuid(), decision: z.enum(["hide", "dismiss"]) })
    .safeParse({ report: form.get("report"), decision: form.get("decision") });
  const page = "/builder-feed/moderation";
  if (!input.success) redirect(page + "?student=failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_peer_review", {
    p_report: input.data.report,
    p_decision: input.data.decision,
  });
  redirect(
    page +
      (result.error || result.data !== true
        ? "?student=failed"
        : "?student=reviewed"),
  );
}

export async function withdrawStudentPeerPermission(form: FormData) {
  const link = z.uuid().safeParse(form.get("link"));
  if (!link.success) redirect("/guardian?drafts=failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_peer_guardian_withdraw", {
    p_link: link.data,
  });
  redirect(
    "/guardian?drafts=" +
      (result.error || result.data !== true ? "failed" : "peer_withdrawn"),
  );
}
