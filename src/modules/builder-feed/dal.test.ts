import { beforeEach, expect, test, vi } from "vitest";
import {
  hasBuilderAccess,
  loadBuilderActivity,
  loadBuilderFeed,
  loadReportQueue,
  searchBuilders,
} from "./dal";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  signed: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    rpc: mocks.rpc,
    storage: { from: mocks.from },
  }),
}));
const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const id = "55555555-5555-4555-8555-555555555555";
const post = {
  id,
  author: a,
  handle: "test_builder",
  title: "Fix the shelf",
  caption: "Improved it.",
  liked: false,
  viewed: false,
  following: false,
  reposted: false,
  reshared_by: null,
  likes: 0,
  views: 0,
  comment_count: 34,
};
const ok = (data: unknown) => ({ data, error: null });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.from.mockReturnValue({ createSignedUrls: mocks.signed });
});

test("loads one page and signs opt-in avatars and video links in separate batches", async () => {
  mocks.rpc
    .mockResolvedValueOnce(
      ok({ access: true, posts: Array.from({ length: 9 }, () => post) }),
    )
    .mockResolvedValueOnce(
      ok([{ id: a, handle: post.handle, name: "Builder", photo: true }]),
    )
    .mockResolvedValueOnce(ok({ followers: 2, following: 1, likes: 7 }));
  mocks.from.mockImplementation(() => ({
    createSignedUrls: mocks.signed.mockImplementation((paths: string[]) =>
      Promise.resolve(
        ok(
          paths.map((path) => ({
            path,
            signedUrl: path.endsWith("/avatar")
              ? "private-photo"
              : "private-clip",
          })),
        ),
      ),
    ),
  }));
  const feed = await loadBuilderFeed(false, 12, a);
  expect(feed.posts).toHaveLength(8);
  expect(feed.more).toBe(true);
  expect(feed.posts[0]).toMatchObject({
    src: "private-clip",
    comment_count: 34,
    card: { avatar: "private-photo" },
  });
  expect(feed.stats).toEqual({ followers: 2, following: 1, likes: 7 });
  expect(mocks.rpc).toHaveBeenNthCalledWith(2, "builder_feed_cards", {
    p_users: [a],
  });
  expect(mocks.from.mock.calls).toEqual([
    ["builder-clips"],
    ["builder-avatars"],
  ]);
});

test("no storage signing for empty feeds; missing private media and profiles are not fabricated", async () => {
  mocks.rpc.mockResolvedValueOnce(ok({ access: false, posts: [] }));
  expect(await loadBuilderFeed(false, 0)).toMatchObject({
    access: false,
    posts: [],
    profile: null,
    stats: null,
  });
  expect(mocks.from).not.toHaveBeenCalled();
  mocks.rpc
    .mockResolvedValueOnce(ok({ access: true, posts: [post] }))
    .mockResolvedValueOnce(ok(null));
  mocks.signed.mockResolvedValueOnce(ok(null));
  const feed = await loadBuilderFeed(false, 0, b, id);
  expect(feed.posts[0]).toMatchObject({ src: null, card: null });
  expect(feed.profile).toBeNull();
  expect(mocks.rpc).not.toHaveBeenCalledWith(
    "builder_feed_profile_stats",
    expect.anything(),
  );
  mocks.rpc.mockResolvedValueOnce({ data: null, error: "failed" });
  await expect(loadBuilderFeed(true, 0)).rejects.toThrow(
    "BUILDER_FEED_UNAVAILABLE",
  );
});

test("search, Activity and moderation do not request media; invalid responses fail closed", async () => {
  mocks.rpc
    .mockResolvedValueOnce(ok(true))
    .mockResolvedValueOnce(ok(false))
    .mockResolvedValueOnce(ok({ builders: [], builds: [] }))
    .mockResolvedValueOnce(ok({ invalid: true }))
    .mockResolvedValueOnce(ok([]))
    .mockResolvedValueOnce({ data: [], error: "failed" })
    .mockResolvedValueOnce(ok([]))
    .mockResolvedValueOnce(ok(null));
  expect(await hasBuilderAccess()).toBe(true);
  expect(await hasBuilderAccess()).toBe(false);
  expect(await searchBuilders("builder")).toEqual({ builders: [], builds: [] });
  expect(await searchBuilders("builder")).toBeNull();
  expect(await loadBuilderActivity()).toEqual([]);
  expect(await loadBuilderActivity()).toBeNull();
  expect(await loadReportQueue()).toEqual([]);
  expect(await loadReportQueue()).toBeNull();
  expect(mocks.from).not.toHaveBeenCalled();
});
