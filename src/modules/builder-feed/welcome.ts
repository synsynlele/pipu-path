import "server-only";
import { z } from "zod";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";
import {
  welcomeCursor,
  welcomePageSize,
  type WelcomeCursor,
  type WelcomePage,
} from "./welcome-page-contract";
import { clipBucket, feedEnabled } from "./contract";
import { mixDiscoveryCycle } from "./feed-order";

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

export async function loadPublicWelcomeClips(post: string | null = null) {
  if (!publicWelcomeEnabled()) return [];
  try {
    const client = createServiceRoleSupabaseClient();
    const { data, error } = await lookup(client)("builder_feed_welcome_list", {
      p_post: post,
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

const pageRows = z
  .array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      object_path: z.string(),
      shared_at: welcomeCursor.shape.at,
    }),
  )
  .max(welcomePageSize + 1);

export async function loadPublicWelcomePage(
  before?: WelcomeCursor,
  mix?: string,
  cycle = 0,
): Promise<WelcomePage | null> {
  if (!publicWelcomeEnabled()) return { clips: [], next: null };
  try {
    const client = createServiceRoleSupabaseClient();
    const getPage = client.rpc.bind(client) as unknown as (
      name: "builder_feed_welcome_page",
      args: { p_before_at: string | null; p_before_id: string | null },
    ) => PromiseLike<{ data: unknown; error: unknown }>;
    const { data, error } = await getPage("builder_feed_welcome_page", {
      p_before_at: before?.at ?? null,
      p_before_id: before?.id ?? null,
    });
    const result = pageRows.safeParse(data);
    if (error || !result.success) return null;
    const slice = result.data.slice(0, welcomePageSize);
    if (!slice.length) return { clips: [], next: null };
    const last = slice[slice.length - 1];
    const { data: signed, error: signingError } = await client.storage
      .from(clipBucket)
      .createSignedUrls(
        slice.map((row) => row.object_path),
        180,
      );
    if (signingError || !signed) return null;
    const sources = new Map(signed.map((item) => [item.path, item.signedUrl]));
    const ordered = mix
      ? mixDiscoveryCycle(slice, "public:" + mix, cycle, (row) => ({
          id: row.id,
          creator: row.object_path.split("/")[0],
        }))
      : slice;
    return {
      clips: ordered.flatMap((row) => {
        const src = sources.get(row.object_path);
        return src ? [{ id: row.id, title: row.title, src }] : [];
      }),
      next:
        result.data.length > welcomePageSize
          ? { at: last.shared_at, id: last.id }
          : null,
    };
  } catch {
    return null;
  }
}
