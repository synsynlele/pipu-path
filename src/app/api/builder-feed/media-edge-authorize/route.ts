import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { feedClient } from "@/modules/builder-feed/dal";
import {
  privateClipBucket,
  studentClipObject,
} from "@/modules/builder-feed/student-clip-server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/service-role";

// Draft-only. Both flags and the shared secret must be provisioned privately.
// The service credential never leaves Vercel, and Vercel returns no media bytes.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const params = z.object({ draft: z.uuid(), review: z.boolean() }).strict();
const digest = (value: string) => createHash("sha256").update(value).digest();
export async function POST(request: Request) {
  const denied = () => new Response(null, { status: 404, headers });
  const secret = process.env.PRIVATE_MEDIA_EDGE_AUTH_SECRET;
  const supplied = request.headers.get("X-Private-Media-Edge-Auth");
  if (
    !feedEnabled() ||
    process.env.PRIVATE_MEDIA_EDGE_ENABLED !== "true" ||
    !secret ||
    secret.length < 32 ||
    !supplied ||
    !timingSafeEqual(digest(supplied), digest(secret))
  )
    return denied();
  try {
    const body = params.safeParse(await request.json());
    if (!body.success) return denied();
    const { draft, review } = body.data;
    const { rpc } = await feedClient();
    const args = { p_draft: draft, p_moderation: review };
    const access = await rpc("builder_feed_student_clip_access", args);
    if (access.error || access.data !== true) return denied();
    const service = createServiceRoleSupabaseClient();
    const serviceRpc = service.rpc.bind(service) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: unknown }>;
    const resolved = await serviceRpc(
      "builder_feed_student_clip_service_path",
      { p_draft: draft },
    );
    const path = studentClipObject.safeParse(resolved.data);
    if (resolved.error || !path.success || !path.data.endsWith("/" + draft))
      return denied();
    const { data, error } = await service.storage
      .from(privateClipBucket)
      .createSignedUrl(path.data, 30);
    if (error || !data?.signedUrl) return denied();
    // Recheck after signing, as access may have changed during the request.
    const recheck = await rpc("builder_feed_student_clip_access", args);
    if (recheck.error || recheck.data !== true) return denied();
    return Response.json({ key: path.data, src: data.signedUrl }, { headers });
  } catch {
    return denied();
  }
}
