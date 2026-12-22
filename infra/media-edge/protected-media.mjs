// Draft-only portable edge core. No real provider or live route is configured.
const MAX = 2 * 1024 * 1024;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie",
};
const empty = (status, extra = {}) =>
  new Response(null, { status, headers: { ...privateHeaders, ...extra } });
const exactPath = (path, draft) => {
  if (typeof path !== "string") return false;
  const parts = path.split("/");
  return parts.length === 2 && uuid.test(parts[0]) && parts[1] === draft;
};

export function parseRange(value) {
  if (value === null) return null;
  const suffix = /^bytes=-(\d{1,10})$/.exec(value);
  if (suffix) {
    const count = Math.min(Number(suffix[1]), MAX);
    return count > 0 ? { header: `bytes=-${count}`, suffix: count } : false;
  }
  const match = /^bytes=(\d{1,10})-(\d{0,10})$/.exec(value);
  if (!match) return false;
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), MAX - 1) : null;
  if (start >= MAX || (end !== null && end < start)) return false;
  return { header: `bytes=${start}-${end ?? ""}`, start, end };
}

function boundedLength(value) {
  if (!value || !/^\d{1,7}$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 && n <= MAX ? n : null;
}
function contentRange(value, range, length) {
  const m = /^bytes (\d{1,7})-(\d{1,7})\/(\d{1,7})$/.exec(value ?? "");
  if (!m) return null;
  const start = Number(m[1]),
    end = Number(m[2]),
    total = boundedLength(m[3]);
  if (!total || end < start || end >= total || end - start + 1 !== length)
    return null;
  if ("suffix" in range) {
    if (start !== Math.max(0, total - range.suffix) || end !== total - 1)
      return null;
  } else if (
    start !== range.start ||
    end !== Math.min(range.end ?? total - 1, total - 1)
  )
    return null;
  return `bytes ${start}-${end}/${total}`;
}
async function discard(response) {
  await response.body?.cancel().catch(() => undefined);
}
async function boundedBytes(response, length) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(length);
  let offset = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) return offset === length ? bytes : null;
      if (offset + next.value.byteLength > length) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      bytes.set(next.value, offset);
      offset += next.value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

// Each call to authorize must independently consult current account permission
// and resolve the canonical object key. A bearer URL is deliberately not enough.
export function createProtectedMediaHandler({ authorize, readObject }) {
  return async (request) => {
    const denied = () => empty(404);
    try {
      const url = new URL(request.url);
      if (
        request.method !== "GET" ||
        url.pathname !== "/api/builder-feed/student-clip"
      )
        return denied();
      const draft = url.searchParams.get("draft");
      const review = url.searchParams.get("review");
      if (
        !draft ||
        !uuid.test(draft) ||
        url.searchParams.getAll("draft").length !== 1 ||
        url.searchParams.getAll("review").length > 1 ||
        (review !== null && review !== "1") ||
        [...url.searchParams.keys()].some(
          (k) => k !== "draft" && k !== "review",
        )
      )
        return denied();
      const context = { draft, review: review === "1", request };
      const key = await authorize(context);
      if (!exactPath(key, draft)) return denied();
      const range = parseRange(request.headers.get("Range"));
      if (range === false) return empty(416);
      const response = await readObject(key, range, request.signal);
      if (!(response instanceof Response)) return denied();
      if (range && response.status === 416) {
        const total = /^bytes \*\/(\d{1,7})$/.exec(
          response.headers.get("Content-Range") ?? "",
        );
        await discard(response);
        if ((await authorize(context)) !== key) return denied();
        return empty(
          416,
          total && boundedLength(total[1])
            ? { "Content-Range": `bytes */${total[1]}` }
            : {},
        );
      }
      const length = boundedLength(response.headers.get("Content-Length"));
      const type = response.headers.get("Content-Type");
      const encoding = response.headers.get("Content-Encoding");
      const validatedRange =
        range && length
          ? contentRange(response.headers.get("Content-Range"), range, length)
          : null;
      if (
        response.status !== (range ? 206 : 200) ||
        (type !== "video/mp4" && type !== "video/webm") ||
        !length ||
        (range && !validatedRange) ||
        (encoding && encoding !== "identity")
      ) {
        await discard(response);
        return denied();
      }
      const bytes = await boundedBytes(response, length);
      if (!bytes || (await authorize(context)) !== key) return denied();
      return new Response(bytes, {
        status: range ? 206 : 200,
        headers: {
          ...privateHeaders,
          "Accept-Ranges": "bytes",
          "Content-Type": type,
          "Content-Length": String(bytes.byteLength),
          ...(validatedRange ? { "Content-Range": validatedRange } : {}),
        },
      });
    } catch {
      return denied();
    }
  };
}
