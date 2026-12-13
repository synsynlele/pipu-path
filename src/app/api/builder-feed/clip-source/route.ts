import { z } from "zod";
import { NextResponse } from "next/server";
import {
  clipBucket,
  feedEnabled,
  feedResponse,
} from "@/modules/builder-feed/contract";
import { feedClient } from "@/modules/builder-feed/dal";
import { loadPublicWelcomeClips } from "@/modules/builder-feed/welcome";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const post = z.uuid().safeParse(params.get("post"));
  const audience = params.get("audience");
  const deny = () => NextResponse.json(null, { status: 404, headers });
  if (!post.success || !feedEnabled()) return deny();
  try {
    if (audience === "public") {
      const [clip] = await loadPublicWelcomeClips(post.data);
      return clip?.id === post.data
        ? NextResponse.json({ src: clip.src }, { headers })
        : deny();
    }
    const author = z.uuid().safeParse(params.get("author"));
    if (audience !== "signed-in" || !author.success) return deny();
    const { client, rpc } = await feedClient();
    const result = await rpc("builder_feed_list", {
      p_following: false,
      p_offset: 0,
      p_builder: author.data,
      p_post: post.data,
    });
    const parsed = feedResponse.safeParse(result.data);
    if (
      result.error ||
      !parsed.success ||
      !parsed.data.access ||
      !parsed.data.posts.some(
        (p) => p.id === post.data && p.author === author.data,
      )
    )
      return deny();
    const { data, error } = await client.storage
      .from(clipBucket)
      .createSignedUrl(`${author.data}/${post.data}`, 180);
    return error || !data?.signedUrl
      ? deny()
      : NextResponse.json({ src: data.signedUrl }, { headers });
  } catch {
    return deny();
  }
}
