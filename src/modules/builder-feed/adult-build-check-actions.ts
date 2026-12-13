"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { feedEnabled } from "./contract";
import { feedClient } from "./dal";

const buildPath = "/builder-feed/build-check";
const reviewPath = buildPath + "/review";

export async function submitAdultBuildCheck(form: FormData) {
  const choice = form.get("choice");
  const post = z.uuid().safeParse(form.get("post"));
  if (
    !feedEnabled() ||
    (choice !== "withdraw" && (choice !== "submit" || !post.success))
  )
    redirect(buildPath + "?result=failed");
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_adult_build_check_submit", {
    p_post: post.data ?? null,
    p_withdraw: choice === "withdraw",
  });
  redirect(
    buildPath +
      (result.data === true && !result.error
        ? "?result=saved"
        : "?result=failed"),
  );
}

export async function decideAdultBuildCheck(form: FormData) {
  const parsed = z
    .object({
      builder: z.uuid(),
      post: z.uuid(),
      choice: z.enum(["approve", "decline", "revoke"]),
    })
    .safeParse({
      builder: form.get("builder"),
      post: form.get("post"),
      choice: form.get("choice"),
    });
  if (!feedEnabled() || !parsed.success)
    redirect(reviewPath + "?result=failed");
  const { rpc } = await feedClient();
  const { builder, post, choice } = parsed.data;
  const result = await rpc("builder_feed_adult_build_check_decide", {
    p_builder: builder,
    p_post: post,
    p_choice: choice,
    p_checked: form.get("checked") === "on",
  });
  redirect(
    reviewPath +
      (result.data === true && !result.error
        ? "?result=saved"
        : "?result=failed"),
  );
}
