import "server-only";
import { z } from "zod";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";
import { clipBucket, feedEnabled } from "./contract";

export function publicWelcomeEnabled() {
  return feedEnabled() && process.env.BUILDER_FEED_PUBLIC_WELCOME === "true";
}

const rows = z
  .array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      object_path: z.string(),
    }),
  )
  .max(8);

function lookup(client: ReturnType<typeof createServiceRoleSupabaseClient>) {
  return client.rpc.bind(client) as unknown as (
    name: "builder_feed_welcome_list",
    args: { p_post: string | null },
  ) => PromiseLike<{ data: unknown; error: unknown }>;
}

export async function loadPublicWelcomeClips() {
  if (!publicWelcomeEnabled()) return [];
  try {
    const client = createServiceRoleSupabaseClient();
    const { data, error } = await lookup(client)("builder_feed_welcome_list", {
      p_post: null,
    });
    const result = rows.safeParse(data);
    if (error || !result.success || !result.data.length) return [];
    const { data: signed, error: signingError } = await client.storage
      .from(clipBucket)
      .createSignedUrls(
        result.data.map((row) => row.object_path),
        180,
      );
    if (signingError || !signed) return [];
    const sources = new Map(signed.map((item) => [item.path, item.signedUrl]));
    return result.data.flatMap((row) => {
      const src = sources.get(row.object_path);
      return src ? [{ id: row.id, title: row.title, src }] : [];
    });
  } catch {
    return [];
  }
}
