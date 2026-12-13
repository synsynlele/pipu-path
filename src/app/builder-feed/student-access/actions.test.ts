import { afterEach, expect, test, vi } from "vitest";
import { prepareStudentSharingLink, submitSamePhoneConsent } from "./actions";

const mocks = vi.hoisted(() => ({
  identity: vi.fn(),
  rpc: vi.fn(),
  adultRpc: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  assurance: vi.fn(),
  profile: vi.fn(),
  allow: vi.fn(),
  refresh: vi.fn(),
  newClient: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.refresh }));
vi.mock("@/modules/builder-feed/student-gallery", () => ({
  galleryNotice: "student-feed-participants-handle-v2",
}));
vi.mock("@/modules/identity/infrastructure/rate-limit", () => ({
  allowAuthAttempt: mocks.allow,
}));
vi.mock("@/lib/config/env", () => ({
  requireSupabasePublicEnvironment: () => ({
    url: "https://supabase.example.test",
    anonKey: "test-public-key",
  }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.newClient }));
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

const linkId = "84cc11fd-4692-417e-9aa8-d0d749cef0ab";
function guardianForm(consent: boolean) {
  const form = new FormData();
  form.set("email", "guardian@example.test");
  form.set("password", "sample-password");
  form.set("relationship", "parent");
  if (consent) form.set("consent", "on");
  // These untrusted fields must never influence the target.
  form.set("requestId", "someone-else");
  form.set("code", "someone-elses-code");
  return form;
}
function startGuardianTest(adultId = "parent") {
  vi.stubEnv("BUILDER_FEED_PILOT", "true");
  mocks.identity.mockResolvedValue(eligible);
  mocks.allow.mockResolvedValue(true);
  mocks.signIn.mockResolvedValue({
    data: {
      session: {},
      user: { id: adultId, email_confirmed_at: "2026-12-13T12:00:00Z" },
    },
  });
  mocks.signOut.mockResolvedValue({});
  mocks.assurance.mockResolvedValue({
    data: { nextLevel: "aal1", currentLevel: "aal1" },
    error: null,
  });
  mocks.profile.mockResolvedValue({
    data: {
      is_minor: false,
      age_band: "25_plus",
      account_status: "active",
      safeguarding_review_required: false,
    },
  });
  const lookup = {
    select: () => lookup,
    eq: () => lookup,
    maybeSingle: mocks.profile,
  };
  mocks.newClient.mockReturnValue({
    auth: {
      signInWithPassword: mocks.signIn,
      signOut: mocks.signOut,
      mfa: { getAuthenticatorAssuranceLevel: mocks.assurance },
    },
    from: () => lookup,
    rpc: mocks.adultRpc,
  });
  mocks.rpc.mockResolvedValue({
    data: { status: "pending", requestId: linkId, code: "ABCD1234ABCD1234" },
    error: null,
  });
  mocks.adultRpc
    .mockResolvedValueOnce({ data: linkId, error: null })
    .mockResolvedValueOnce({ data: true, error: null });
}

test("one explicitly consenting guardian submits into the existing review from a non-persisted session", async () => {
  startGuardianTest();
  const r = await submitSamePhoneConsent(
    { submitted: false, message: "" },
    guardianForm(true),
  );
  expect(r).toEqual({
    submitted: true,
    message: expect.stringContaining("one-time check"),
  });
  expect(mocks.newClient).toHaveBeenCalledWith(
    expect.any(String),
    "test-public-key",
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    },
  );
  expect(mocks.adultRpc).toHaveBeenNthCalledWith(
    1,
    "grant_guardian_authorization",
    {
      request_code_input: "ABCD1234ABCD1234",
      policy_version_input: "2026-10-10-guardian-v1",
      relationship_input: "parent",
    },
  );
  expect(mocks.adultRpc).toHaveBeenNthCalledWith(
    2,
    "builder_feed_student_gallery_guardian_request",
    {
      p_link: linkId,
      p_action: "request",
      p_notice: "student-feed-participants-handle-v2",
    },
  );
  expect(mocks.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
});

test("an unchecked box, student credentials and a guardian MFA requirement cannot submit consent", async () => {
  startGuardianTest("student");
  let r = await submitSamePhoneConsent(
    { submitted: false, message: "" },
    guardianForm(false),
  );
  expect(r.submitted).toBe(false);
  expect(mocks.signIn).not.toHaveBeenCalled();
  r = await submitSamePhoneConsent(
    { submitted: false, message: "" },
    guardianForm(true),
  );
  expect(r.submitted).toBe(false);
  expect(mocks.adultRpc).not.toHaveBeenCalled();
  mocks.signIn.mockResolvedValue({
    data: { session: {}, user: { id: "adult", email_confirmed_at: "today" } },
  });
  mocks.assurance.mockResolvedValue({
    data: { nextLevel: "aal2", currentLevel: "aal1" },
    error: null,
  });
  r = await submitSamePhoneConsent(
    { submitted: false, message: "" },
    guardianForm(true),
  );
  expect(r.submitted).toBe(false);
  expect(mocks.adultRpc).not.toHaveBeenCalled();
});
