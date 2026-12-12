import { NextResponse } from "next/server";
import { resolvePublicWelcomeClip } from "@/modules/builder-feed/welcome";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const url = await resolvePublicWelcomeClip(id);
  const headers = { "Cache-Control": "private, no-store" };
  return url
    ? NextResponse.redirect(url, { status: 307, headers })
    : new NextResponse(null, { status: 404, headers });
}
