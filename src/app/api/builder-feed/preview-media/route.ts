import { feedEnabled } from "@/modules/builder-feed/contract";
import { feedClient } from "@/modules/builder-feed/dal";
import { previewDemoObject } from "@/modules/builder-feed/preview-demo";
import { demoMp4 } from "./demo-bytes";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
function unavailable() {
  return new Response(null, { status: 404, headers });
}
export async function GET(request: Request) {
  if (!feedEnabled()) return unavailable();
  const { rpc } = await feedClient();
  const allowed = await rpc("builder_feed_preview_object", {
    p_name: previewDemoObject,
  });
  if (allowed.error || allowed.data !== true) return unavailable();

  const clip = Uint8Array.from(Buffer.from(demoMp4, "base64"));
  const base = {
    ...headers,
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
  };
  const range = request.headers.get("range");
  if (!range)
    return new Response(clip, {
      headers: { ...base, "Content-Length": String(clip.length) },
    });
  const part = /^bytes=(\d*)-(\d*)$/.exec(range);
  const invalid = () =>
    new Response(null, {
      status: 416,
      headers: { ...base, "Content-Range": `bytes */${clip.length}` },
    });
  if (!part || (!part[1] && !part[2])) return invalid();
  const start = part[1]
    ? Number(part[1])
    : Math.max(0, clip.length - Number(part[2]));
  const end =
    part[1] && part[2]
      ? Math.min(clip.length - 1, Number(part[2]))
      : clip.length - 1;
  if (
    !(Number.isSafeInteger(start) && Number.isSafeInteger(end)) ||
    start > end
  )
    return invalid();
  const body = clip.slice(start, end + 1);
  return new Response(body, {
    status: 206,
    headers: {
      ...base,
      "Content-Length": String(body.length),
      "Content-Range": `bytes ${start}-${end}/${clip.length}`,
    },
  });
}
