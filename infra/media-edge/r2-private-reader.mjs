// R2 read adapter for the protected media handler. Draft only.
// The caller must resolve a migration-verified canonical key and authorize
// before and after the read. This adapter is not wired into production.
const maxBytes = 2 * 1024 * 1024;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function canonical(key) {
  return (
    typeof key === "string" &&
    key.split("/").length === 2 &&
    key.split("/").every((part) => uuid.test(part))
  );
}
export async function readPrivateR2Clip(bucket, key, range, signal) {
  if (signal?.aborted || !canonical(key)) return null;
  try {
    const head = await bucket.head(key);
    if (
      !head ||
      !Number.isInteger(head.size) ||
      head.size < 1 ||
      head.size > maxBytes ||
      !head.etag ||
      !head.version
    )
      return null;
    const type = head.httpMetadata?.contentType;
    if (
      (type !== "video/mp4" && type !== "video/webm") ||
      (head.httpMetadata?.contentEncoding &&
        head.httpMetadata.contentEncoding !== "identity")
    )
      return null;
    let offset = 0,
      end = head.size - 1;
    if (range) {
      if ("suffix" in range) {
        if (!Number.isSafeInteger(range.suffix) || range.suffix <= 0)
          return null;
        offset = Math.max(0, head.size - range.suffix);
      } else {
        if (
          !Number.isSafeInteger(range.start) ||
          range.start < 0 ||
          (range.end !== null &&
            (!Number.isSafeInteger(range.end) || range.end < range.start))
        )
          return null;
        offset = range.start;
        if (range.end !== null) end = Math.min(range.end, end);
      }
      if (offset >= head.size || offset > end)
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${head.size}` },
        });
    }
    if (signal?.aborted) return null;
    const length = end - offset + 1;
    const result = await bucket.get(key, {
      onlyIf: { etagMatches: head.etag },
      ...(range ? { range: { offset, length } } : {}),
    });
    if (!result?.body) return null;
    if (
      signal?.aborted ||
      result.version !== head.version ||
      result.etag !== head.etag ||
      result.size !== head.size ||
      result.httpMetadata?.contentType !== type ||
      (result.httpMetadata?.contentEncoding &&
        result.httpMetadata.contentEncoding !== "identity") ||
      (range &&
        (result.range?.offset !== offset || result.range?.length !== length))
    ) {
      await result.body.cancel().catch(() => undefined);
      return null;
    }
    return new Response(result.body, {
      status: range ? 206 : 200,
      headers: {
        "Content-Type": type,
        "Content-Length": String(length),
        ...(range
          ? { "Content-Range": `bytes ${offset}-${end}/${head.size}` }
          : {}),
      },
    });
  } catch {
    return null;
  }
}
