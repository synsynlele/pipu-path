import { beforeEach, describe, expect, it, vi } from "vitest";
const stubs = vi.hoisted(() => ({
  rpc: vi.fn(),
  serviceRpc: vi.fn(),
  fetch: vi.fn(),
  parse: vi.fn(),
}));
vi.mock("@/modules/builder-feed/contract", () => ({ feedEnabled: () => true }));
vi.mock("@/modules/builder-feed/dal", () => ({
  feedClient: async () => ({ rpc: stubs.rpc }),
}));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleSupabaseClient: () => ({ rpc: stubs.serviceRpc }),
}));
vi.mock("@/modules/builder-feed/student-clip-server", () => ({
  studentClipObject: {
    safeParse: (value: unknown) =>
      typeof value === "string"
        ? { success: true, data: value }
        : { success: false },
  },
}));
vi.mock("@/modules/builder-feed/student-clip-range", () => ({
  fetchPrivateStudentClip: stubs.fetch,
  parseStudentClipRange: stubs.parse,
}));
import { GET } from "./route";
const id = "12345678-1234-4567-8910-000000000001";
const path = "12345678-1234-4567-8910-000000000002/" + id;
const request = (range?: string) =>
  new Request("http://localhost/api/builder-feed/student-clip?draft=" + id, {
    headers: range ? { range } : undefined,
  });
beforeEach(() => {
  vi.resetAllMocks();
  stubs.serviceRpc.mockResolvedValue({ data: path });
  stubs.parse.mockReturnValue({ header: "bytes=1-2", start: 1, end: 2 });
  stubs.fetch.mockResolvedValue({
    status: 206,
    bytes: new TextEncoder().encode("23"),
    type: "video/webm",
    contentRange: "bytes 1-2/4",
  });
});
describe("authorized student object route", () => {
  it("never requests a path or bytes for an unauthorized caller", async () => {
    stubs.rpc.mockResolvedValue({ data: false });
    expect((await GET(request("bytes=1-2"))).status).toBe(404);
    expect(stubs.serviceRpc).not.toHaveBeenCalled();
    expect(stubs.fetch).not.toHaveBeenCalled();
  });
  it("does not return bytes after guardian or moderation access changes mid-request", async () => {
    stubs.rpc
      .mockResolvedValueOnce({ data: true })
      .mockResolvedValueOnce({ data: false });
    expect((await GET(request("bytes=1-2"))).status).toBe(404);
  });
  it("returns precisely the verified bytes and no private path or upstream headers", async () => {
    stubs.rpc.mockResolvedValue({ data: true });
    const response = await GET(request("bytes=1-2"));
    expect(stubs.fetch).toHaveBeenCalledWith(
      path,
      { header: "bytes=1-2", start: 1, end: 2 },
      expect.anything(),
    );
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 1-2/4");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Location")).toBeNull();
    expect(response.headers.get("Authorization")).toBeNull();
    expect(await response.text()).toBe("23");
  });
  it("rejects invalid or unavailable ranges without workaround downloads", async () => {
    stubs.rpc.mockResolvedValue({ data: true });
    stubs.parse.mockReturnValueOnce(false);
    expect((await GET(request("invalid"))).status).toBe(416);
    expect(stubs.fetch).not.toHaveBeenCalled();
    stubs.fetch
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ status: 416, contentRange: "bytes */4" });
    expect((await GET(request("bytes=1-2"))).status).toBe(404);
    expect((await GET(request("bytes=8-"))).status).toBe(416);
  });
  it("does not permit impersonating a moderator", async () => {
    stubs.rpc.mockResolvedValue({ data: false });
    expect((await GET(new Request(request().url + "&review=1"))).status).toBe(
      404,
    );
    expect(stubs.rpc).toHaveBeenCalledWith("builder_feed_student_clip_access", {
      p_draft: id,
      p_moderation: true,
    });
  });
});
