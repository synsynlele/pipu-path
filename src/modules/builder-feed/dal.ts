import "server-only";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { clipBucket, feedResponse, pageSize } from "./contract";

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
) {
  const { client, rpc } = await feedClient();
  const response = await rpc("builder_feed_list", {
    p_following: following,
    p_offset: offset,
    p_builder: builder,
  });
  if (response.error) throw new Error("BUILDER_FEED_UNAVAILABLE");
  const parsed = feedResponse.parse(response.data);
  const pathPosts = parsed.posts.slice(0, pageSize);
  const signed = pathPosts.length
    ? await client.storage.from(clipBucket).createSignedUrls(
        pathPosts.map((p) => `${p.author}/${p.id}`),
        180,
      )
    : null;
  const urls = new Map(signed?.data?.map((x) => [x.path, x.signedUrl]));
  return {
    ...parsed,
    more: parsed.posts.length > pageSize && offset < 960,
    posts: pathPosts.map((p) => ({
      ...p,
      src: urls.get(`${p.author}/${p.id}`) ?? null,
    })),
  };
}
