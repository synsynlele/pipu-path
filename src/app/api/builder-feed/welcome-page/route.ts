import { NextResponse } from "next/server";
import { loadPublicWelcomePage } from "@/modules/builder-feed/welcome";
import { discoveryWindow } from "@/modules/builder-feed/feed-order";
import { welcomeCursor } from "@/modules/builder-feed/welcome-page-contract";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const cursor = welcomeCursor.safeParse({
    at: params.get("at"),
    id: params.get("id"),
  });
  const headers = { "Cache-Control": "private, no-store" };
  if (!cursor.success) return NextResponse.json(null, { status: 400, headers });
  const mix = params.get("mix");
  const page = mix
    ? await loadPublicWelcomePage(cursor.data, discoveryWindow(mix))
    : await loadPublicWelcomePage(cursor.data);
  return NextResponse.json(page, { status: page ? 200 : 503, headers });
}
