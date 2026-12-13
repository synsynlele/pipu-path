import { z } from "zod";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { feedClient } from "@/modules/builder-feed/dal";
import {
  privateClipBucket,
  studentClipObject,
} from "@/modules/builder-feed/student-clip-server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";

export const dynamic = "force-dynamic";
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie",
};

export async function GET(request: Request) {
  const denied = () =>
    new Response(null, { status: 404, headers: privateHeaders });
  if (!feedEnabled()) return denied();
  const query = new URL(request.url).searchParams;
  const draft = z.uuid().safeParse(query.get("draft"));
  if (!draft.success) return denied();
  const params = {
    p_draft: draft.data,
    p_moderation: query.get("review") === "1",
  };
  const { rpc } = await feedClient();
  const access = await rpc("builder_feed_student_clip_access", params);
  if (access.error || access.data !== true) return denied();
  const service = createServiceRoleSupabaseClient();
  const serviceRpc = service.rpc.bind(service) as unknown as (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  const resolved = await serviceRpc("builder_feed_student_clip_service_path", {
    p_draft: draft.data,
  });
  const path = studentClipObject.safeParse(resolved.data);
  if (resolved.error || !path.success || !path.data.endsWith("/" + draft.data))
    return denied();
  const { data: clip, error } = await service.storage
    .from(privateClipBucket)
    .download(path.data);
  if (
    error ||
    !clip?.size ||
    clip.size > 2 * 1024 * 1024 ||
    (clip.type !== "video/mp4" && clip.type !== "video/webm")
  )
    return denied();

  const bytes = await clip.arrayBuffer();
  // Recheck consent and removal after the bounded storage fetch.
  const recheck = await rpc("builder_feed_student_clip_access", params);
  if (recheck.error || recheck.data !== true) return denied();
  const headers = {
    ...privateHeaders,
    "Content-Type": clip.type,
    "Accept-Ranges": "bytes",
  };
  const range = request.headers.get("range");
  if (!range)
    return new Response(bytes, {
      headers: { ...headers, "Content-Length": String(clip.size) },
    });
  const match = /^bytes=(\d+)-(\d*)$/.exec(range);
  const start = Number(match?.[1]);
  const end = match?.[2]
    ? Math.min(Number(match[2]), clip.size - 1)
    : clip.size - 1;
  if (
    !match ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start > end
  )
    return new Response(null, {
      status: 416,
      headers: { ...headers, "Content-Range": `bytes */${clip.size}` },
    });
  return new Response(bytes.slice(start, end + 1), {
    status: 206,
    headers: {
      ...headers,
      "Content-Range": `bytes ${start}-${end}/${clip.size}`,
      "Content-Length": String(end - start + 1),
    },
  });
}
