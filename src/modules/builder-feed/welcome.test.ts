import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  sign: vi.fn(),
  from: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleSupabaseClient: () => ({
    rpc: mocks.rpc,
    storage: { from: mocks.from },
  }),
}));
import { loadPublicWelcomeClips, loadPublicWelcomePage } from "./welcome";

const at = "2026-12-12T22:00:00+00:00";
const rows = Array.from({ length: 9 }, (_, i) => ({
  id: `e4000b11-529e-44b8-8336-fa910505ff0${i}`,
  title: `Build ${i}`,
  object_path: `test/${i}`,
  shared_at: at,
}));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BUILDER_FEED_PILOT", "true");
  vi.stubEnv("BUILDER_FEED_PUBLIC_WELCOME", "true");
  mocks.from.mockReturnValue({ createSignedUrls: mocks.sign });
  mocks.sign.mockImplementation(async (paths: string[]) => ({
    data: paths.map((path) => ({
      path,
      signedUrl: `https://test.invalid/${path}`,
    })),
    error: null,
  }));
});
afterEach(() => vi.unstubAllEnvs());

it("does not read or sign assets when the public welcome is off", async () => {
  vi.stubEnv("BUILDER_FEED_PUBLIC_WELCOME", "");
  expect(await loadPublicWelcomeClips()).toEqual([]);
  expect(await loadPublicWelcomePage()).toEqual({ clips: [], next: null });
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("signs only the eight eligible rows and advances the cursor without exposing paths", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: rows, error: null });
  const first = await loadPublicWelcomePage();
  expect(first?.clips).toHaveLength(8);
  expect(first?.clips[0]).toEqual({
    id: rows[0].id,
    title: rows[0].title,
    src: "https://test.invalid/test/0",
  });
  expect(first?.next).toEqual({ at, id: rows[7].id });
  expect(mocks.sign).toHaveBeenCalledWith(
    rows.slice(0, 8).map((row) => row.object_path),
    180,
  );
  mocks.rpc.mockResolvedValueOnce({ data: [rows[8]], error: null });
  expect(await loadPublicWelcomePage(first!.next!)).toMatchObject({
    clips: [{ id: rows[8].id }],
    next: null,
  });
  expect(mocks.rpc).toHaveBeenLastCalledWith("builder_feed_welcome_page", {
    p_before_at: at,
    p_before_id: rows[7].id,
  });
});

it("fails closed on malformed rows, failed reads and failed signatures", async () => {
  mocks.rpc.mockResolvedValueOnce({
    data: [{ ...rows[0], shared_at: "invalid" }],
    error: null,
  });
  expect(await loadPublicWelcomePage()).toBeNull();
  mocks.rpc.mockRejectedValueOnce(new Error("offline"));
  expect(await loadPublicWelcomePage()).toBeNull();
  mocks.rpc.mockResolvedValue({ data: [rows[1]], error: null });
  mocks.sign.mockResolvedValue({ data: null, error: new Error("offline") });
  expect(await loadPublicWelcomePage()).toBeNull();
  expect(await loadPublicWelcomeClips()).toEqual([]);
});

it("preserves the first-page fallback if the paging function is not installed", async () => {
  mocks.rpc.mockResolvedValueOnce({
    data: null,
    error: new Error("not installed"),
  });
  expect(await loadPublicWelcomePage()).toBeNull();
  mocks.rpc.mockResolvedValueOnce({ data: [rows[0]], error: null });
  expect(await loadPublicWelcomeClips()).toMatchObject([{ id: rows[0].id }]);
  mocks.rpc.mockResolvedValueOnce({ data: [], error: null });
  expect(await loadPublicWelcomePage()).toEqual({ clips: [], next: null });
});

it("mixes only the eligible guest page without moving its chronological cursor", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: rows, error: null });
  const mixed = await loadPublicWelcomePage(undefined, "public-test");
  expect(mixed?.clips.map((clip) => clip.id)).not.toEqual(
    rows.slice(0, 8).map((row) => row.id),
  );
  expect(mixed?.clips.map((clip) => clip.id).sort()).toEqual(
    rows
      .slice(0, 8)
      .map((row) => row.id)
      .sort(),
  );
  expect(mixed?.next).toEqual({ at, id: rows[7].id });
  mocks.rpc.mockResolvedValueOnce({ data: [rows[8]], error: null });
  expect(
    await loadPublicWelcomePage(mixed!.next!, "public-test"),
  ).toMatchObject({
    clips: [{ id: rows[8].id }],
    next: null,
  });
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
  expect(mocks.sign).toHaveBeenCalledTimes(2);
});
