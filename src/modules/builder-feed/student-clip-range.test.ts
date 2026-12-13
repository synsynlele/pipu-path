import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({ env: vi.fn(), fetch: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/config/env", () => ({ readServerEnvironment: fixture.env }));
vi.mock("./student-clip-server", () => ({
  privateClipBucket: "student-project-clips",
  studentClipObject: {
    safeParse: (path: string) => ({
      success: /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(path),
    }),
  },
}));
import {
  fetchPrivateStudentClip,
  parseStudentClipRange,
  studentClipBytes,
  type ClipRequest,
} from "./student-clip-range";
const object =
  "12345678-1234-4567-8910-000000000001/12345678-1234-4567-8910-000000000002";
const signal = () => new AbortController().signal;
const range = (header: string) => parseStudentClipRange(header) as ClipRequest;
const body = (
  value: string,
  status = 206,
  headers: Record<string, string> = {},
) =>
  new Response(value, {
    status,
    headers: {
      "Content-Type": "video/webm",
      "Content-Length": String(value.length),
      "Content-Range": "bytes 1-2/4",
      ...headers,
    },
  });

beforeEach(() => {
  vi.resetAllMocks();
  fixture.env.mockReturnValue({
    NEXT_PUBLIC_SUPABASE_URL: "https://storage.example.test",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-service",
  });
  vi.stubGlobal("fetch", fixture.fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("student playback ranges", () => {
  it("parses exactly one bounded byte range", () => {
    expect(parseStudentClipRange(null)).toBeNull();
    expect(parseStudentClipRange("bytes=1-2")).toEqual({
      header: "bytes=1-2",
      start: 1,
      end: 2,
    });
    expect(parseStudentClipRange("bytes=7-")).toEqual({
      header: "bytes=7-",
      start: 7,
      end: null,
    });
    expect(parseStudentClipRange("bytes=-2")).toEqual({
      header: "bytes=-2",
      suffix: 2,
    });
    expect(parseStudentClipRange("bytes=0-9999999999")).toEqual({
      header: `bytes=0-${studentClipBytes - 1}`,
      start: 0,
      end: studentClipBytes - 1,
    });
    expect(parseStudentClipRange("bytes=-9999999999")).toEqual({
      header: `bytes=-${studentClipBytes}`,
      suffix: studentClipBytes,
    });
    for (const bad of [
      "bytes=-0",
      "bytes=4-1",
      "items=1-2",
      "bytes=0-1,4-5",
      "bytes=99999999-",
    ])
      expect(parseStudentClipRange(bad)).toBe(false);
  });
  it("asks the exact authenticated Storage object for precisely the requested upstream bytes", async () => {
    fixture.fetch.mockResolvedValue(body("23"));
    const clip = await fetchPrivateStudentClip(
      object,
      range("bytes=1-2"),
      signal(),
    );
    expect(fixture.fetch.mock.calls[0][0].href).toBe(
      "https://storage.example.test/storage/v1/object/authenticated/student-project-clips/" +
        object,
    );
    expect(fixture.fetch.mock.calls[0][1]).toMatchObject({
      cache: "no-store",
      redirect: "error",
      headers: {
        apikey: "fixture-service",
        Authorization: "Bearer fixture-service",
        Range: "bytes=1-2",
      },
    });
    expect(clip).toMatchObject({
      status: 206,
      type: "video/webm",
      contentRange: "bytes 1-2/4",
    });
    expect(clip && clip.status !== 416 ? Array.from(clip.bytes) : null).toEqual(
      [50, 51],
    );
  });
  it("supports a bounded suffix and whole-object read without prefetching extra data", async () => {
    fixture.fetch
      .mockResolvedValueOnce(
        body("34", 206, { "Content-Range": "bytes 2-3/4" }),
      )
      .mockResolvedValueOnce(body("1234", 200));
    await expect(
      fetchPrivateStudentClip(object, range("bytes=-2"), signal()),
    ).resolves.toMatchObject({ status: 206, contentRange: "bytes 2-3/4" });
    await expect(
      fetchPrivateStudentClip(object, null, signal()),
    ).resolves.toMatchObject({ status: 200, contentRange: null });
    expect(fixture.fetch.mock.calls[1][1].headers).not.toHaveProperty("Range");
  });
  it("does not fall back to a full download when Storage does not honour Range", async () => {
    fixture.fetch
      .mockResolvedValueOnce(body("1234", 200))
      .mockResolvedValueOnce(
        body("34", 206, { "Content-Range": "bytes 2-3/4" }),
      )
      .mockResolvedValueOnce(
        body("23", 206, { "Content-Range": "bytes 1-2/99999999" }),
      )
      .mockResolvedValueOnce(body("23", 206, { "Content-Encoding": "gzip" }));
    for (let i = 0; i < 4; i++)
      await expect(
        fetchPrivateStudentClip(object, range("bytes=1-2"), signal()),
      ).resolves.toBeNull();
  });
  it("refuses unbounded total, forged metadata, and advertised lengths unlike delivered bytes", async () => {
    fixture.fetch
      .mockResolvedValueOnce(body("234", 206, { "Content-Length": "2" }))
      .mockResolvedValueOnce(body("2", 206, { "Content-Length": "2" }))
      .mockResolvedValueOnce(body("23", 206, { "Content-Type": "text/html" }))
      .mockResolvedValueOnce(body("23", 206, { "Content-Length": "2097153" }));
    for (let i = 0; i < 4; i++)
      await expect(
        fetchPrivateStudentClip(object, range("bytes=1-2"), signal()),
      ).resolves.toBeNull();
  });
  it("passes only sanitized unsatisfiable ranges, not storage errors or redirects", async () => {
    fixture.fetch
      .mockResolvedValueOnce(body("", 416, { "Content-Range": "bytes */4" }))
      .mockResolvedValueOnce(body("", 416, { "Content-Range": "broken" }))
      .mockRejectedValueOnce(new Error("network"));
    await expect(
      fetchPrivateStudentClip(object, range("bytes=9-"), signal()),
    ).resolves.toEqual({ status: 416, contentRange: "bytes */4" });
    await expect(
      fetchPrivateStudentClip(object, range("bytes=9-"), signal()),
    ).resolves.toEqual({ status: 416, contentRange: null });
    await expect(
      fetchPrivateStudentClip(object, range("bytes=9-"), signal()),
    ).resolves.toBeNull();
  });
  it("never contacts a nontrusted origin, malformed object or missing environment", async () => {
    await expect(
      fetchPrivateStudentClip("../person", null, signal()),
    ).resolves.toBeNull();
    fixture.env
      .mockReturnValueOnce({
        NEXT_PUBLIC_SUPABASE_URL: "http://storage.example.test",
        SUPABASE_SERVICE_ROLE_KEY: "fixture",
      })
      .mockReturnValueOnce({});
    await expect(
      fetchPrivateStudentClip(object, null, signal()),
    ).resolves.toBeNull();
    await expect(
      fetchPrivateStudentClip(object, null, signal()),
    ).resolves.toBeNull();
    expect(fixture.fetch).not.toHaveBeenCalled();
  });
});
