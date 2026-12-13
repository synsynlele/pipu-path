import { afterEach, expect, test, vi } from "vitest";
import { prepareStudentSharingLink } from "./actions";

const mocks = vi.hoisted(() => ({ identity: vi.fn(), rpc: vi.fn() }));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  getIdentityState: mocks.identity,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({ rpc: mocks.rpc }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

const eligible = {
  user: { id: "student" },
  checkpoint: { status: "completed" },
  profile: {
    is_minor: true,
    account_status: "active",
    age_band: "16_17",
    safeguarding_review_required: false,
  },
};

test("only an eligible signed-in student may request their own link", async () => {
  vi.stubEnv("BUILDER_FEED_PILOT", "true");
  mocks.identity.mockResolvedValue({
    ...eligible,
    profile: { ...eligible.profile, age_band: "under_13" },
  });
  expect((await prepareStudentSharingLink()).code).toBe("");
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.identity.mockResolvedValue(eligible);
  mocks.rpc.mockResolvedValue({
    data: { status: "pending", code: "ABCD1234ABCD1234" },
    error: null,
  });
  expect((await prepareStudentSharingLink()).code).toBe("ABCD1234ABCD1234");
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(
    "ensure_guardian_authorization_request",
  );
});

test("a linked guardian is asked to request separate sharing permission", async () => {
  vi.stubEnv("BUILDER_FEED_PILOT", "true");
  mocks.identity.mockResolvedValue(eligible);
  mocks.rpc.mockResolvedValue({
    data: { status: "granted", code: null },
    error: null,
  });
  expect(await prepareStudentSharingLink()).toEqual({
    code: "",
    message: expect.stringMatching(/request Builder Feed project permission/),
  });
});
