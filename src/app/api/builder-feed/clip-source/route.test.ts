import { beforeEach, expect, it, vi } from "vitest";
const { load, rpc, sign, enabled } = vi.hoisted(() => ({
  load: vi.fn(),
  rpc: vi.fn(),
  sign: vi.fn(),
  enabled: vi.fn(),
}));
vi.mock("@/modules/builder-feed/welcome", () => ({
  loadPublicWelcomeClips: load,
}));
vi.mock("@/modules/builder-feed/dal", () => ({
  feedClient: async () => ({
    rpc,
    client: { storage: { from: () => ({ createSignedUrl: sign }) } },
  }),
}));
vi.mock("@/modules/builder-feed/contract", async (original) => ({
  ...(await original<typeof import("@/modules/builder-feed/contract")>()),
  feedEnabled: enabled,
}));
import { GET } from "./route";

const post = "9b250d0b-e140-40af-9e1b-249dcab559e0";
const author = "71d87835-5737-42cd-9c63-97446e4af4bd";
const src = "https://test.invalid/new-clip";
const request = (audience: string) =>
  new Request(
    `https://test.invalid/?post=${post}&audience=${audience}&author=${author}`,
  );

beforeEach(() => {
  vi.resetAllMocks();
  enabled.mockReturnValue(true);
});

it("refreshes only an exact eligible public clip without caching", async () => {
  load.mockResolvedValueOnce([{ id: post, src }]).mockResolvedValueOnce([]);
  const allowed = await GET(request("public"));
  expect(await allowed.json()).toEqual({ src });
  expect(allowed.headers.get("cache-control")).toContain("no-store");
  expect(load).toHaveBeenCalledWith(post);
  expect((await GET(request("public"))).status).toBe(404);
  expect(sign).not.toHaveBeenCalled();
});

it("uses viewer-scoped listing before signing and denies unavailable clips", async () => {
  rpc
    .mockResolvedValueOnce({ data: { access: false, posts: [] } })
    .mockResolvedValueOnce({
      data: {
        access: true,
        posts: [
          {
            id: post,
            author,
            handle: "builder",
            title: "Build",
            caption: "",
            liked: false,
            viewed: false,
            reposted: false,
            reshared_by: null,
            following: false,
            likes: 0,
            views: 0,
          },
        ],
      },
    });
  sign.mockResolvedValue({ data: { signedUrl: src } });
  expect((await GET(request("signed-in"))).status).toBe(404);
  expect(sign).not.toHaveBeenCalled();
  const result = await GET(request("signed-in"));
  expect(await result.json()).toEqual({ src });
  expect(rpc).toHaveBeenCalledWith(
    "builder_feed_list",
    expect.objectContaining({ p_builder: author, p_post: post }),
  );
  expect(sign).toHaveBeenCalledWith(`${author}/${post}`, 180);
});
