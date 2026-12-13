"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { feedClient } from "./dal";
import { studentDraftNotice } from "./student-drafts";
import {
  purgeOwnedStudentClip,
  studentClipObject,
} from "./student-clip-server";

const draft = z.object({
  title: z.string().trim().min(1).max(80),
  tried: z.string().trim().min(1).max(240),
  changed: z.string().trim().min(1).max(240),
});

export async function saveStudentDraft(form: FormData) {
  const value = draft.safeParse({
    title: form.get("title"),
    tried: form.get("tried"),
    changed: form.get("changed"),
  });
  if (!value.success) redirect("/builder-feed/projects?result=failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_save", {
    p_title: value.data.title,
    p_tried: value.data.tried,
    p_changed: value.data.changed,
  });
  redirect(
    result.error || result.data !== true
      ? "/builder-feed/projects?result=failed"
      : "/builder-feed/projects?result=saved",
  );
}

export async function removeStudentDraft(form: FormData) {
  const raw = form.get("draft");
  const one = z.uuid().safeParse(raw);
  if (!one.success && raw !== "all")
    redirect("/builder-feed/projects?result=failed");
  const id = one.success ? one.data : null;
  if (!(await purgeOwnedStudentClip(id)))
    redirect("/builder-feed/projects?result=failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_remove", { p_draft: id });
  redirect(
    result.error || result.data !== true
      ? "/builder-feed/projects?result=failed"
      : "/builder-feed/projects?result=deleted",
  );
}

export async function requestStudentDraftPermission(form: FormData) {
  const link = z.uuid().safeParse(form.get("link"));
  const command = z
    .enum(["request", "withdraw"])
    .safeParse(form.get("command"));
  if (
    !link.success ||
    !command.success ||
    (command.data === "request" && form.get("acceptance") !== "on")
  )
    redirect("/guardian?drafts=failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_guardian_request", {
    p_link: link.data,
    p_action: command.data,
    p_notice: command.data === "request" ? studentDraftNotice : null,
  });
  redirect(
    result.error || result.data !== true
      ? "/guardian?drafts=failed"
      : command.data === "withdraw"
        ? "/guardian?drafts=withdrawn"
        : "/guardian?drafts=requested",
  );
}

export async function reserveStudentClip(draft: string) {
  const id = z.uuid().safeParse(draft);
  if (!id.success) return null;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_clip_reserve", {
    p_draft: id.data,
  });
  const path = studentClipObject.safeParse(result.data);
  return !result.error && path.success && path.data.endsWith("/" + id.data)
    ? path.data
    : null;
}

export async function removeStudentClip(form: FormData) {
  const id = z.uuid().safeParse(form.get("draft"));
  if (!id.success || !(await purgeOwnedStudentClip(id.data)))
    redirect("/builder-feed/projects?result=failed");
  redirect("/builder-feed/projects?result=clip_removed");
}

export async function beginStudentClipPost(draft: string) {
  const id = z.uuid().safeParse(draft);
  if (!id.success) return null;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_clip_begin_post", {
    p_draft: id.data,
  });
  const path = studentClipObject.safeParse(result.data);
  return !result.error && path.success && path.data.endsWith("/" + id.data)
    ? path.data
    : null;
}

export async function shareUploadedStudentClip(
  draft: string,
  acknowledged: boolean,
) {
  const id = z.uuid().safeParse(draft);
  if (!id.success || acknowledged !== true) return false;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_student_gallery_share", {
    p_draft: id.data,
    p_enabled: true,
  });
  return !result.error && result.data === true;
}
