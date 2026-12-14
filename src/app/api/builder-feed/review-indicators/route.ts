import { feedEnabled } from "@/modules/builder-feed/contract";
import { feedClient } from "@/modules/builder-feed/dal";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  if (!feedEnabled()) return new Response(null, { status: 404, headers });
  const { rpc } = await feedClient();
  const result = await rpc("builder_feed_review_indicators", {});
  if (result.error) return new Response(null, { status: 503, headers });
  return Response.json(result.data, { headers });
}
