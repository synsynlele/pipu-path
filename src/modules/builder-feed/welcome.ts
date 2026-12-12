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
    return !error && result.success
      ? result.data.map(({ id, title }) => ({ id, title }))
      : [];
  } catch {
    return [];
  }
}

export async function resolvePublicWelcomeClip(id: string) {
  if (!publicWelcomeEnabled() || !z.uuid().safeParse(id).success) return null;
  try {
    const client = createServiceRoleSupabaseClient();
    const { data, error } = await lookup(client)("builder_feed_welcome_list", {
      p_post: id,
    });
    const result = rows.safeParse(data);
    if (error || !result.success || result.data.length !== 1) return null;
    const row = result.data[0];
    const parts = row.object_path.split("/");
    if (
      row.id !== id ||
      parts.length !== 2 ||
      !z.uuid().safeParse(parts[0]).success ||
      parts[1] !== id
    )
      return null;
    const { data: signed, error: signingError } = await client.storage
      .from(clipBucket)
      .createSignedUrl(row.object_path, 180);
    return !signingError ? (signed?.signedUrl ?? null) : null;
  } catch {
    return null;
  }
}
