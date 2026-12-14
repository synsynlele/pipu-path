import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { completeIdentityAction } from "./checkpoint-actions";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  updateUser: vi.fn(),
  getUser: vi.fn(),
  publicWelcome: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));
vi.mock("@/modules/builder-feed/welcome", () => ({
  publicWelcomeEnabled: mocks.publicWelcome,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: mocks.getUser, updateUser: mocks.updateUser },
    rpc: mocks.rpc,
  }),
}));

const previous = { status: "idle", message: "" } as const;
function account(acknowledge = true, ageBand = "18_24") {
  const form = new FormData();
  form.set("preferred_name", "Builder");
  form.set("username", "builder");
  form.set("age_band", ageBand);
  form.set("accept_terms", "on");
  form.set("accept_privacy", "on");
  form.set("accept_ai", "on");
  if (acknowledge) form.set("understood", "on");
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BUILDER_FEED_PILOT", "true");
  mocks.publicWelcome.mockReturnValue(true);
  mocks.getUser.mockResolvedValue({ data: { user: { id: "builder" } } });
  mocks.updateUser.mockResolvedValue({ error: null });
  mocks.rpc.mockResolvedValue({ error: null });
});

afterEach(() => vi.unstubAllEnvs());

it("saves the Feed notice before completing adult setup and opening Feed", async () => {
  await expect(completeIdentityAction(previous, account())).rejects.toThrow(
    "REDIRECT:/builder-feed",
  );
  expect(mocks.updateUser).toHaveBeenCalledWith({
    data: { builder_feed_visibility_notice: "welcome-public-v1" },
  });
  expect(mocks.updateUser).toHaveBeenCalledBefore(mocks.rpc);
  expect(mocks.rpc).toHaveBeenCalledWith("builder_feed_join_beta", {
    p_terms_version: "feed-beta-1",
  });
});

it("keeps setup incomplete if the notice is missing or could not be saved", async () => {
  const missing = await completeIdentityAction(previous, account(false));
  expect(missing.message).toContain("Confirm who can watch");
  expect(mocks.updateUser).not.toHaveBeenCalled();

  mocks.updateUser.mockResolvedValue({ error: { message: "unavailable" } });
  const failed = await completeIdentityAction(previous, account());
  expect(failed.message).toContain("Feed acknowledgement");
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("sends students to parent approval after saving identity", async () => {
  mocks.publicWelcome.mockReturnValue(false);
  await expect(
    completeIdentityAction(previous, account(false, "13_15")),
  ).rejects.toThrow("REDIRECT:/onboarding/guardian");
  expect(mocks.updateUser).not.toHaveBeenCalled();
  expect(mocks.rpc).toHaveBeenCalledWith(
    "complete_identity_checkpoint",
    expect.objectContaining({ accept_ai: false }),
  );
});
