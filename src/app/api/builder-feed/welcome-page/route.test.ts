import { beforeEach, expect, it, vi } from "vitest";
const load = vi.hoisted(() => vi.fn());
vi.mock("@/modules/builder-feed/welcome", () => ({
  loadPublicWelcomePage: load,
}));
import { GET } from "./route";
import { discoveryWindow } from "@/modules/builder-feed/feed-order";

const cursor = new URLSearchParams({
  at: "2026-12-12T22:00:00+00:00",
  id: "9b250d0b-e140-40af-9e1b-249dcab559e0",
});

beforeEach(() => load.mockReset());

it("rejects invalid cursors without looking up a post", async () => {
  expect((await GET(new Request("https://test.invalid/?id=bad"))).status).toBe(
    400,
  );
  expect(load).not.toHaveBeenCalled();
});

it("serves valid pages without caching and errors if the lookup is down", async () => {
  load
    .mockResolvedValueOnce({ clips: [], next: null })
    .mockResolvedValueOnce(null);
  const request = new Request(`https://test.invalid/?${cursor}`);
  const response = await GET(request);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(await response.json()).toEqual({ clips: [], next: null });
  expect((await GET(request)).status).toBe(503);
});

it("restarts by using the same public-only loader and never mixes a restart with a cursor", async () => {
  load.mockResolvedValue({ clips: [], next: null });
  const mix = discoveryWindow();
  expect(
    (await GET(new Request(`https://test.invalid/?start=1&mix=${mix}&cycle=1`)))
      .status,
  ).toBe(200);
  expect(load).toHaveBeenCalledExactlyOnceWith(undefined, mix, 1);
  expect(
    (await GET(new Request("https://test.invalid/?start=1&id=bad"))).status,
  ).toBe(400);
});
