import { Blob } from "node:buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";
const stubs = vi.hoisted(() => ({
  rpc: vi.fn(),
  serviceRpc: vi.fn(),
  download: vi.fn(),
}));
vi.mock("@/modules/builder-feed/contract", () => ({ feedEnabled: () => true }));
vi.mock("@/modules/builder-feed/dal", () => ({
  feedClient: async () => ({ rpc: stubs.rpc }),
}));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleSupabaseClient: () => ({
    rpc: stubs.serviceRpc,
    storage: { from: () => ({ download: stubs.download }) },
  }),
}));
vi.mock("@/modules/builder-feed/student-clip-server", () => ({
  privateClipBucket: "student-project-clips",
  studentClipObject: {
    safeParse: (value: unknown) =>
      typeof value === "string"
        ? { success: true, data: value }
        : { success: false },
  },
}));
import { GET } from "./route";
const id = "12345678-1234-4567-8910-000000000001";
const path = "12345678-1234-4567-8910-000000000002/" + id;
const request = (range?: string) =>
  new Request("http://localhost/api/builder-feed/student-clip?draft=" + id, {
    headers: range ? { range } : undefined,
  });
beforeEach(() => {
  stubs.rpc.mockReset();
  stubs.serviceRpc.mockReset();
  stubs.serviceRpc.mockResolvedValue({ data: path });
  stubs.download.mockReset();
  stubs.download.mockResolvedValue({
    data: new Blob(["1234"], { type: "video/webm" }),
    error: null,
  });
});
describe("private student clip", () => {
  it("does not fetch an object for a non-owner", async () => {
    stubs.rpc.mockResolvedValue({ data: null, error: null });
    expect((await GET(request())).status).toBe(404);
    expect(stubs.serviceRpc).not.toHaveBeenCalled();
    expect(stubs.download).not.toHaveBeenCalled();
  });
  it("denies playback if guardian permission changes during storage read", async () => {
    stubs.rpc
      .mockResolvedValueOnce({ data: true })
      .mockResolvedValueOnce({ data: null });
    expect((await GET(request())).status).toBe(404);
  });
  it("supports same-origin media ranges without sending storage URLs", async () => {
    stubs.rpc.mockResolvedValue({ data: true });
    const response = await GET(request("bytes=1-2"));
    expect(response.status).toBe(206);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Range")).toBe("bytes 1-2/4");
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).toBe("23");
  });
  it("denies replay of a reviewer URL to an ordinary signed-in account", async () => {
    stubs.rpc.mockResolvedValue({ data: false });
    const review = request("bytes=0-1");
    const result = await GET(
      new Request(review.url + "&review=1", { headers: review.headers }),
    );
    expect(result.status).toBe(404);
    expect(stubs.rpc).toHaveBeenCalledWith("builder_feed_student_clip_access", {
      p_draft: id,
      p_moderation: true,
    });
  });
  it("does not serve unexpected storage types or sizes", async () => {
    stubs.rpc.mockResolvedValue({ data: true });
    stubs.download.mockResolvedValue({
      data: new Blob(["oops"], { type: "text/html" }),
    });
    expect((await GET(request())).status).toBe(404);
  });
  it("returns an unsatisfiable range for offsets beyond the clip", async () => {
    stubs.rpc.mockResolvedValue({ data: true });
    expect(await GET(request("bytes=40-")).then((r) => r.status)).toBe(416);
  });
});
