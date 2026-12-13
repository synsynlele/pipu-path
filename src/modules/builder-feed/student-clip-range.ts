import "server-only";
import { readServerEnvironment } from "@/lib/config/env";
import { privateClipBucket, studentClipObject } from "./student-clip-server";

export const studentClipBytes = 2 * 1024 * 1024;
type ClipRange =
  | { header: string; start: number; end: number | null }
  | { header: string; suffix: number };
export type ClipRequest = ClipRange | null;

export function parseStudentClipRange(
  value: string | null,
): ClipRequest | false {
  if (value === null) return null;
  const suffix = /^bytes=-(\d{1,10})$/.exec(value);
  if (suffix) {
    const count = Math.min(Number(suffix[1]), studentClipBytes);
    return count > 0 ? { header: `bytes=-${count}`, suffix: count } : false;
  }
  const interval = /^bytes=(\d{1,10})-(\d{0,10})$/.exec(value);
  if (!interval) return false;
  const start = Number(interval[1]);
  const end = interval[2]
    ? Math.min(Number(interval[2]), studentClipBytes - 1)
    : null;
  if (start >= studentClipBytes || (end !== null && end < start)) return false;
  return { header: `bytes=${start}-${end ?? ""}`, start, end };
}

function boundedPositive(value: string | null): number | null {
  if (!value || !/^\d{1,7}$/.test(value)) return null;
  const count = Number(value);
  return count > 0 && count <= studentClipBytes ? count : null;
}

function validContentRange(
  value: string | null,
  range: ClipRange,
  length: number,
) {
  const match = /^bytes (\d{1,7})-(\d{1,7})\/(\d{1,7})$/.exec(value ?? "");
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = boundedPositive(match[3]);
  if (
    total === null ||
    end < start ||
    end >= total ||
    end - start + 1 !== length
  )
    return null;
  if ("suffix" in range) {
    if (end !== total - 1 || start !== Math.max(0, total - range.suffix))
      return null;
  } else if (
    start !== range.start ||
    end !== Math.min(range.end ?? total - 1, total - 1)
  )
    return null;
  return `bytes ${start}-${end}/${total}`;
}

async function readBounded(response: Response, length: number) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const output = new Uint8Array(length);
  let offset = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) return offset === length ? output : null;
      if (offset + next.value.byteLength > length) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      output.set(next.value, offset);
      offset += next.value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

type ClipBytes =
  | { status: 416; contentRange: string | null }
  | {
      status: 200 | 206;
      bytes: Uint8Array<ArrayBuffer>;
      type: string;
      contentRange: string | null;
    };

export async function fetchPrivateStudentClip(
  object: string,
  range: ClipRequest,
  signal: AbortSignal,
): Promise<ClipBytes | null> {
  if (!studentClipObject.safeParse(object).success) return null;
  const environment = readServerEnvironment();
  const base = environment.NEXT_PUBLIC_SUPABASE_URL;
  const key = environment.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  const origin = new URL(base);
  if (
    origin.protocol !== "https:" &&
    !(
      origin.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(origin.hostname)
    )
  )
    return null;
  const pathname = [privateClipBucket, ...object.split("/")]
    .map(encodeURIComponent)
    .join("/");
  const url = new URL("/storage/v1/object/authenticated/" + pathname, origin);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        ...(range ? { Range: range.header } : {}),
      },
    });
    if (range && response.status === 416) {
      const total = /^bytes \*\/(\d{1,7})$/.exec(
        response.headers.get("content-range") ?? "",
      );
      await response.body?.cancel().catch(() => undefined);
      return {
        status: 416,
        contentRange:
          total && boundedPositive(total[1])
            ? `bytes */${Number(total[1])}`
            : null,
      };
    }
    const type = response.headers.get("content-type");
    const length = boundedPositive(response.headers.get("content-length"));
    const encoding = response.headers.get("content-encoding");
    const status = range ? 206 : 200;
    const contentRange =
      range && length
        ? validContentRange(
            response.headers.get("content-range"),
            range,
            length,
          )
        : null;
    if (
      response.status !== status ||
      (type !== "video/mp4" && type !== "video/webm") ||
      length === null ||
      (range !== null && !contentRange) ||
      (encoding && encoding !== "identity")
    ) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    const bytes = await readBounded(response, length);
    return bytes ? { status, bytes, type, contentRange } : null;
  } catch {
    return null;
  }
}
