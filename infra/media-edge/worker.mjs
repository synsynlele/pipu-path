import { createProtectedMediaHandler } from "./protected-media.mjs";

// No routes, secrets or deployed bindings are provisioned in this draft.
// Uses the existing private storage bucket as a transitional origin.
function httpsOrigin(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      u.pathname === "/" &&
      !u.search &&
      !u.hash
      ? u.origin
      : null;
  } catch {
    return null;
  }
}
export function createEdgeApplication(env, send = fetch) {
  const host = httpsOrigin(env.PUBLIC_APP_ORIGIN);
  const storage = httpsOrigin(env.SUPABASE_STORAGE_ORIGIN);
  const secret = env.PRIVATE_MEDIA_EDGE_AUTH_SECRET;
  const unavailable = () =>
    new Response(null, {
      status: 404,
      headers: {
        "Cache-Control": "private, no-store",
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
      },
    });
  return async (request) => {
    if (
      !host ||
      !storage ||
      typeof secret !== "string" ||
      secret.length < 32 ||
      new URL(request.url).origin !== host ||
      !request.headers.get("Cookie")
    )
      return unavailable();
    // Request-local mutable state: never reuse a media link across users.
    let ticket = null;
    const handle = createProtectedMediaHandler({
      authorize: async ({ draft, review, request }) => {
        ticket = null;
        const auth = await send(
          new Request(host + "/api/builder-feed/media-edge-authorize", {
            method: "POST",
            redirect: "error",
            cache: "no-store",
            headers: {
              "Content-Type": "application/json",
              Cookie: request.headers.get("Cookie"),
              "X-Private-Media-Edge-Auth": secret,
            },
            body: JSON.stringify({ draft, review }),
            signal: AbortSignal.any([
              request.signal,
              AbortSignal.timeout(10000),
            ]),
          }),
        );
        // Until an isolated browser verifies cookie refresh, fail closed on rotation.
        if (auth.status !== 200 || auth.headers.has("Set-Cookie")) return null;
        const type = auth.headers.get("Content-Type");
        if (!type?.startsWith("application/json")) return null;
        const data = await auth.json();
        if (
          !data ||
          typeof data.key !== "string" ||
          typeof data.src !== "string"
        )
          return null;
        const url = new URL(data.src);
        // Fixed origin and exact existing bucket/key; no arbitrary URLs or redirects.
        if (
          url.origin !== storage ||
          url.username ||
          url.password ||
          url.hash ||
          url.pathname !==
            "/storage/v1/object/sign/student-project-clips/" + data.key ||
          !url.searchParams.get("token")
        )
          return null;
        ticket = { key: data.key, src: url.href };
        return data.key;
      },
      readObject: async (key, range, signal) => {
        if (!ticket || ticket.key !== key) return null;
        const url = ticket.src;
        ticket = null;
        return send(
          new Request(url, {
            redirect: "error",
            cache: "no-store",
            headers: range ? { Range: range.header } : {},
            signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
          }),
        );
      },
    });
    return handle(request);
  };
}
const worker = {
  fetch(request, env) {
    return createEdgeApplication(env)(request);
  },
};

export default worker;
