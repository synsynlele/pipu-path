import { z } from "zod";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { feedClient } from "@/modules/builder-feed/dal";
import { studentClipObject } from "@/modules/builder-feed/student-clip-server";
import {
  fetchPrivateStudentClip,
  parseStudentClipRange,
} from "@/modules/builder-feed/student-clip-range";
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
  const range = parseStudentClipRange(request.headers.get("range"));
  if (range === false)
    return new Response(null, { status: 416, headers: privateHeaders });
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
  const clip = await fetchPrivateStudentClip(path.data, range, request.signal);
  if (!clip) return denied();

  // Recheck every byte request after Storage and before any bytes leave Next.
  const recheck = await rpc("builder_feed_student_clip_access", params);
  if (recheck.error || recheck.data !== true) return denied();
  const headers = {
    ...privateHeaders,
    "Accept-Ranges": "bytes",
    ...(clip.contentRange ? { "Content-Range": clip.contentRange } : {}),
  };
  if (clip.status === 416) return new Response(null, { status: 416, headers });
  return new Response(clip.bytes, {
    status: clip.status,
    headers: {
      ...headers,
      "Content-Type": clip.type,
      "Content-Length": String(clip.bytes.byteLength),
    },
  });
}
