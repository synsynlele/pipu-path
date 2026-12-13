import "server-only";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  avatarBucket,
  clipBucket,
  feedCard,
  feedStats,
  feedActivity,
  feedResponse,
  feedReportQueue,
  feedCommentReportQueue,
  pageSize,
  searchResults,
} from "./contract";

export async function feedClient() {
  const client = await createServerSupabaseClient();
  const rpc = client.rpc.bind(client) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  return { client, rpc };
}

export async function loadBuilderFeed(
  following: boolean,
  offset: number,
  builder: string | null = null,
  post: string | null = null,
) {
  const { client, rpc } = await feedClient();
  const response = await rpc("builder_feed_list", {
    p_following: following,
    p_offset: offset,
    p_builder: builder,
    p_post: post,
  });
  if (response.error) throw new Error("BUILDER_FEED_UNAVAILABLE");
  const parsed = feedResponse.parse(response.data);
  const pathPosts = parsed.posts.slice(0, pageSize);
  const ids = [
    ...new Set([
      ...pathPosts.map((p) => p.author),
      ...(builder ? [builder] : []),
    ]),
  ];
  // Clip signing can run alongside the creator lookup, not after it.
  const signedRequest = pathPosts.length
    ? client.storage.from(clipBucket).createSignedUrls(
        pathPosts.map((p) => `${p.author}/${p.id}`),
        180,
      )
    : null;
  const responseCards = ids.length
    ? await rpc("builder_feed_cards", { p_users: ids })
    : null;
  const cardCheck = feedCard.array().safeParse(responseCards?.data ?? []);
  const cards = cardCheck.success ? cardCheck.data : [];
  const pictures = cards.filter((c) => c.photo).map((c) => `${c.id}/avatar`);
  const [signedPhotos, stats, signed] = await Promise.all([
    pictures.length
      ? client.storage.from(avatarBucket).createSignedUrls(pictures, 180)
      : null,
    builder && cards.some((card) => card.id === builder)
      ? rpc("builder_feed_profile_stats", { p_user: builder })
      : null,
    signedRequest,
  ]);
  const photoUrls = new Map(
    signedPhotos?.data?.map((x) => [x.path, x.signedUrl]),
  );
  const profiles = new Map(
    cards.map((c) => [
      c.id,
      { ...c, avatar: photoUrls.get(`${c.id}/avatar`) ?? null },
    ]),
  );
  const parsedStats = feedStats.safeParse(stats?.data);
  const urls = new Map(signed?.data?.map((x) => [x.path, x.signedUrl]));
  return {
    ...parsed,
    profile: builder ? (profiles.get(builder) ?? null) : null,
    stats:
      builder && profiles.has(builder) && parsedStats.success
        ? parsedStats.data
        : null,
    more: parsed.posts.length > pageSize && offset < 960,
    posts: pathPosts.map((p) => ({
      ...p,
      card: profiles.get(p.author) ?? null,
      src: urls.get(`${p.author}/${p.id}`) ?? null,
    })),
  };
}

export async function loadBuilderActivity() {
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_activity", {});
  const result = feedActivity.safeParse(response.data);
  return !response.error && result.success ? result.data : null;
}

export async function searchBuilders(query: string) {
  const { rpc } = await feedClient();
  const { data, error } = await rpc("builder_feed_search", { p_query: query });
  const result = searchResults.safeParse(data);
  return !error && result.success ? result.data : null;
}

export async function loadPublicPostingSettings(ownPosts: string[] = []) {
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_my_welcome_settings", {
    p_posts: ownPosts,
  });
  const parsed = z
    .object({ can_share: z.boolean(), posts: z.array(z.uuid()) })
    .safeParse(response.data);
  return !response.error && parsed.success ? parsed.data : null;
}

export async function hasBuilderAccess() {
  const { rpc } = await feedClient();
  const { data, error } = await rpc("builder_feed_me", {});
  return !error && data === true;
}

export async function loadReportQueue() {
  const { rpc } = await feedClient();
  const { data, error } = await rpc("builder_feed_report_queue", {});
  const result = feedReportQueue.safeParse(data);
  return !error && result.success ? result.data : null;
}

export async function loadCommentReportQueue() {
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_comment_report_queue", {});
  const result = feedCommentReportQueue.safeParse(response.data);
  return !response.error && result.success ? result.data : null;
}

export async function builderFeedJoinAvailable() {
  const { rpc } = await feedClient();
  const response = await rpc("builder_feed_beta_available", {});
  return !response.error && response.data === true;
}
