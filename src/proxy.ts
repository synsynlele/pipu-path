import { builderLandingPath } from "@/modules/builder-feed/contract";
import { cityInspiration } from "@/modules/city/domain/city-inspiration";
import { safeNextPath } from "@/modules/identity/application/redirects";
import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { requireSupabasePublicEnvironment } from "@/lib/config/env";
import { refreshSupabaseSession } from "@/lib/supabase/proxy";

const authRoutes = ["/login", "/signup"];
const protectedPrefixes = [
  "/app",
  "/build",
  "/real-quests",
  "/you",
  "/connect",
  "/continue",
  "/discover",
  "/onboarding",
  "/mission",
  "/journey",
  "/quests",
  "/projects",
  "/portfolio",
  "/profile",
  "/guardian",
  "/institution",
  "/passport",
];
const publicProofPattern = /^\/proof\/([a-z0-9-]+)$/;
const publicPassportSharePattern =
  /^\/passport\/share\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function hasPublishedProjectProof(slug: string) {
  const { url, anonKey } = requireSupabasePublicEnvironment();
  const client = createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  const { data, error } = await client.rpc("get_stage9_public_portfolio", {
    slug_input: slug,
  });
  return !error && Array.isArray(data) && data.length > 0;
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Existing Android packages launch here. Keep their entry public even when
  // no account session exists; actual learner routes keep their auth gates.
  if (path === "/continue") {
    const destination = request.nextUrl.clone();
    destination.pathname = "/";
    destination.search = "";
    const response = NextResponse.redirect(destination);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  const publicProofMatch = path.match(publicProofPattern);

  if (publicProofMatch) {
    const published = await hasPublishedProjectProof(publicProofMatch[1]);
    if (!published) {
      const destination = request.nextUrl.clone();
      destination.pathname = "/proof-unavailable";
      destination.search = "";
      return NextResponse.rewrite(destination, { status: 404 });
    }
    return NextResponse.next();
  }

  if (publicPassportSharePattern.test(path)) {
    return NextResponse.next();
  }

  const { response, user } = await refreshSupabaseSession(request);
  // Session refresh can rotate or clear cookies. Redirect responses must
  // deliver those changes too, otherwise the next page sees stale auth.
  function sessionRedirect(destination: URL) {
    const redirected = NextResponse.redirect(destination);
    redirected.headers.set("Cache-Control", "private, no-store");
    response.cookies.getAll().forEach((cookie) => {
      redirected.cookies.set(cookie);
    });
    return redirected;
  }

  // Only these exact Feed entries have signed-out views. The invitation
  // explains how to request access without showing any posts or account data.
  const publicFeedEntry =
    path === "/builder-feed" || path === "/builder-feed/participant";
  if (
    !user &&
    !publicFeedEntry &&
    protectedPrefixes.some((prefix) => path.startsWith(prefix))
  ) {
    const destination = request.nextUrl.clone();
    destination.pathname = "/login";
    const interest =
      path === "/real-quests"
        ? cityInspiration(request.nextUrl.searchParams.get("district"))
        : null;
    destination.search = "";
    destination.searchParams.set(
      "next",
      interest ? `${path}?district=${interest.id}` : path,
    );
    return sessionRedirect(destination);
  }

  if (user && authRoutes.includes(path)) {
    const destination = request.nextUrl.clone();
    destination.pathname = builderLandingPath();
    if (
      path === "/login" &&
      request.nextUrl.searchParams.get("next") === "/account-deletion"
    )
      destination.pathname = "/account-deletion";
    destination.search = "";
    const next = safeNextPath(request.nextUrl.searchParams.get("next"));
    if (
      path === "/login" &&
      (new URL(next, request.url).pathname.startsWith("/real-quests") ||
        new URL(next, request.url).pathname === "/you" ||
        [
          "/builder-feed",
          "/builder-feed/profile",
          "/builder-feed/student-access",
          "/builder-feed/participant",
          "/builder-feed/build-check",
          "/builder-feed/build-check/review",
        ].includes(new URL(next, request.url).pathname))
    ) {
      const target = new URL(next, request.url);
      destination.pathname = target.pathname;
      destination.search = target.search;
    }
    return sessionRedirect(destination);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|apple-icon|pwa/|games/|brand/|city/|downloads/|stage26/|\\.well-known/).*)",
  ],
};
