"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import {
  clipBucket,
  feedAction,
  feedEnabled,
  feedBetaTermsVersion,
  postFields,
  feedComments,
  feedEngagement,
  profileFields,
} from "./contract";
import { feedClient } from "./dal";
import { publicWelcomeEnabled } from "./welcome";

export async function reserveClip(id: string) {
  if (!feedEnabled() || !z.uuid().safeParse(id).success) return null;
  const { client, rpc } = await feedClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return null;
  const r = await rpc("builder_feed_reserve", { p_id: id });
  return !r.error && r.data === true ? `${user.id}/${id}` : null;
}
export async function publishClip(
  id: string,
  title: string,
  caption: string,
  audience: "signed-in" | "public" = "signed-in",
) {
  const post = postFields.safeParse({ title, caption });
  if (!feedEnabled() || !z.uuid().safeParse(id).success || !post.success)
    return false;
  const { rpc } = await feedClient();
  if (audience !== "signed-in" && audience !== "public") return false;
  if (audience === "public" && !publicWelcomeEnabled()) return false;
  const fields = {
    p_id: id,
    p_title: post.data.title,
    p_caption: post.data.caption,
  };
  const r =
    audience === "public"
      ? await rpc("builder_feed_publish_public", {
          ...fields,
          p_notice: "welcome-public-v1",
        })
      : await rpc("builder_feed_publish", fields);
  if (r.error || r.data !== true) return false;
  revalidatePath("/builder-feed");
  return true;
}
export async function changeFeed(raw: z.input<typeof feedAction>) {
  const a = feedAction.safeParse(raw);
  if (!feedEnabled() || !a.success) return false;
  const { client, rpc } = await feedClient();
  const { id, kind, enabled, reason } = a.data;
  const r = await rpc("builder_feed_action", {
    p_id: id,
    p_kind: kind,
    p_enabled: enabled,
    p_reason: reason ?? null,
  });
  if (r.error || r.data !== true) return false;
  if (kind === "remove") {
    const {
      data: { user },
    } = await client.auth.getUser();
    if (user)
      await client.storage.from(clipBucket).remove([`${user.id}/${id}`]);
  }
  if (kind === "block" || kind === "remove") revalidatePath("/builder-feed");
  return true;
}

export async function changePublicWelcome(id: string, share: boolean) {
  if (
    !publicWelcomeEnabled() ||
    !z.uuid().safeParse(id).success ||
    typeof share !== "boolean"
  )
    return false;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_share_welcome", {
    p_post: id,
    p_share: share,
  });
  if (result.error || result.data !== true) return false;
  revalidatePath("/builder-feed");
  return true;
}

export async function readComments(id: string, focus?: string) {
  if (!feedEnabled() || !z.uuid().safeParse(id).success) return null;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_comments", {
    p_post: id,
    p_focus: z.uuid().safeParse(focus).data ?? null,
  });
  if (result.error) return null;
  const parsed = feedComments.safeParse(result.data);
  return parsed.success ? parsed.data : null;
}
export async function changeComment(
  kind: "add" | "delete" | "report",
  id: string,
  text?: string,
) {
  if (
    !feedEnabled() ||
    !z.uuid().safeParse(id).success ||
    !z.enum(["add", "delete", "report"]).safeParse(kind).success
  )
    return false;
  if (
    kind === "add" &&
    !z.string().trim().min(1).max(240).safeParse(text).success
  )
    return false;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_comment_action", {
    p_action: kind,
    p_id: id,
    p_text: text ?? null,
  });
  return !result.error && result.data === true;
}

export async function saveFeedProfile(raw: z.input<typeof profileFields>) {
  const input = profileFields.safeParse(raw);
  if (!feedEnabled() || !input.success) return "invalid";
  const { name, photo, handle, bio } = input.data;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_update_profile", {
    p_name: name,
    p_photo: photo,
    p_handle: handle,
    p_bio: bio,
  });
  if (result.error) return "unavailable";
  if (result.data === "taken" || result.data === "invalid") return result.data;
  if (result.data !== "saved") return "unavailable";
  revalidatePath("/builder-feed");
  revalidatePath("/builder-feed/profile");
  return "saved";
}

export async function followFeedProfile(builder: string, enabled: boolean) {
  if (
    !feedEnabled() ||
    !z.uuid().safeParse(builder).success ||
    typeof enabled !== "boolean"
  )
    return false;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_follow_profile", {
    p_builder: builder,
    p_enabled: enabled,
  });
  if (result.error || result.data !== true) return false;
  revalidatePath("/builder-feed");
  revalidatePath("/builder-feed/profile");
  return true;
}

export async function readEngagement(id: string) {
  if (!feedEnabled() || !z.uuid().safeParse(id).success) return null;
  const { rpc } = await feedClient();
  const { data, error } = await rpc("builder_feed_engagement", { p_post: id });
  const result = feedEngagement.safeParse(data);
  return !error && result.success ? result.data : null;
}

export async function reviewFeedReport(
  id: string,
  disposition: "remove" | "retain",
  subject: "clip" | "comment" = "clip",
) {
  if (
    !feedEnabled() ||
    !z.uuid().safeParse(id).success ||
    !["remove", "retain"].includes(disposition) ||
    !["clip", "comment"].includes(subject)
  )
    return false;
  const { rpc } = await feedClient();
  const result =
    subject === "comment"
      ? await rpc("builder_feed_review_comment", {
          p_comment: id,
          p_disposition: disposition,
        })
      : await rpc("builder_feed_review_report", {
          p_post: id,
          p_disposition: disposition,
        });
  if (result.error || result.data !== true) return false;
  revalidatePath("/builder-feed/moderation");
  return true;
}

export async function joinBuilderFeed(termsVersion: string) {
  if (!feedEnabled() || termsVersion !== feedBetaTermsVersion) return false;
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_join_beta", {
    p_terms_version: termsVersion,
  });
  if (result.error || result.data !== true) return false;
  revalidatePath("/builder-feed");
  revalidatePath("/");
  return true;
}
