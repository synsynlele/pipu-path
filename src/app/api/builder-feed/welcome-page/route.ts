import { NextResponse } from "next/server";
import { loadPublicWelcomePage } from "@/modules/builder-feed/welcome";
import {
  discoveryCycle,
  discoveryWindow,
} from "@/modules/builder-feed/feed-order";
import { welcomeCursor } from "@/modules/builder-feed/welcome-page-contract";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const cursor = welcomeCursor.safeParse({
    at: params.get("at"),
    id: params.get("id"),
  });
  const headers = { "Cache-Control": "private, no-store" };
  const restart =
    params.get("start") === "1" && !params.has("at") && !params.has("id");
  if (!cursor.success && !restart)
    return NextResponse.json(null, { status: 400, headers });
  const mix = params.get("mix");
  const cycle = discoveryCycle(params.get("cycle"));
  const page =
    mix || restart
      ? await loadPublicWelcomePage(cursor.data, discoveryWindow(mix), cycle)
      : await loadPublicWelcomePage(cursor.data);
  return NextResponse.json(page, { status: page ? 200 : 503, headers });
}
