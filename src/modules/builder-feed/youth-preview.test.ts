import { beforeEach, describe, expect, it, vi } from "vitest";

const { enabled, rpc } = vi.hoisted(() => ({ enabled: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./contract", () => ({ feedEnabled: enabled }));
vi.mock("./dal", () => ({ feedClient: async () => ({ rpc }) }));

import { canWatchYouthPreview } from "./youth-preview";
import { GET } from "@/app/api/builder-feed/preview-media/route";

beforeEach(() => {
  vi.resetAllMocks();
  enabled.mockReturnValue(true);
});

describe("reviewed youth Feed media", () => {
  it("returns no body when the pilot is off, a session is rejected, or the gate cannot be read", async () => {
    const req = new Request(
      "https://example.test/api/builder-feed/preview-media",
    );
    enabled.mockReturnValue(false);
    expect((await GET(req)).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
    enabled.mockReturnValue(true);
    rpc
      .mockResolvedValueOnce({ data: false, error: null })
      .mockResolvedValueOnce({ data: true, error: "unavailable" });
    expect((await GET(req)).status).toBe(404);
    expect(await canWatchYouthPreview()).toBe(false);
    expect(rpc).toHaveBeenCalledWith("builder_feed_youth_preview_allowed", {});
  });
  it("returns private uncached byte ranges only after the gate permits access", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const response = await GET(
      new Request("https://example.test/api/builder-feed/preview-media", {
        headers: { Range: "bytes=0-31" },
      }),
    );
    expect(response.status).toBe(206);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Type")).toBe("video/mp4");
    expect((await response.arrayBuffer()).byteLength).toBe(32);
  });
});
