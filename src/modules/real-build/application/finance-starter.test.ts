import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  service: vi.fn(),
  revalidate: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  requireAuthenticatedIdentity: m.auth,
}));
vi.mock("../infrastructure/client", () => ({ buildServiceClient: m.service }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
import { startBuilderStarter, startFinanceStarter } from "./finance-starter";
import { financeStarter } from "../domain/finance-starter";
import { findCuratedStarter } from "../domain/builder-starters";
let calls: unknown[][], results: unknown[];
beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  results = [];
  m.auth.mockResolvedValue({
    user: { id: "owner" },
    profile: { age_band: "13_15" },
  });
  m.redirect.mockImplementation((path: string) => {
    throw new Error(path);
  });
  m.service.mockImplementation(() => ({
    from: (table: string) => {
      calls.push(["from", table]);
      const result = results.shift();
      const q: Record<string, unknown> = {};
      for (const method of ["select", "eq", "insert", "filter"]) {
        q[method] = (...args: unknown[]) => {
          calls.push([method, ...args]);
          return q;
        };
      }
      q.maybeSingle = q.single = () => Promise.resolve(result);
      return q;
    },
  }));
});
const run = (form = new FormData()) =>
  startFinanceStarter({ message: "" }, form);
it("authorizes identity before making or reading an attempt", async () => {
  m.auth.mockRejectedValue(new Error("GUARDIAN_REQUIRED"));
  await expect(run()).rejects.toThrow("GUARDIAN_REQUIRED");
  expect(m.service).not.toHaveBeenCalled();
});
it("does not write for unknown age eligibility", async () => {
  m.auth.mockResolvedValue({
    user: { id: "owner" },
    profile: { age_band: "unknown" },
  });
  expect((await run()).message).toContain("isn’t available");
  expect(m.service).not.toHaveBeenCalled();
});
it("resumes the owned existing Quest instead of creating or replacing one", async () => {
  results = [{ data: { id: "existing" } }];
  await expect(run()).rejects.toThrow("/real-quests/existing");
  expect(calls).toContainEqual(["eq", "user_id", "owner"]);
  expect(calls.some(([method]) => method === "insert")).toBe(false);
});
it("starts a fixed reviewed Quest without sending learner data to a model", async () => {
  results = [
    { data: null },
    { data: null },
    { data: { id: "template" } },
    { data: { id: "new" } },
  ];
  const form = new FormData();
  form.set("user_id", "other");
  form.set("title", "not a trusted title");
  await expect(run(form)).rejects.toThrow("/real-quests/new");
  expect(calls).toContainEqual([
    "insert",
    expect.objectContaining({
      user_id: "owner",
      template_id: "template",
      source: "reviewed",
      challenge: financeStarter.challenge,
    }),
  ]);
  expect(m.revalidate).toHaveBeenCalledWith("/real-quests");
});
it("recovers from two tabs starting the same attempt at once", async () => {
  results = [
    { data: null },
    { data: { id: "template" } },
    { error: { code: "23505" } },
    { data: { id: "winner" } },
  ];
  await expect(run()).rejects.toThrow("/real-quests/winner");
  expect(
    calls.filter(
      ([method, key, user]) =>
        method === "eq" && key === "user_id" && user === "owner",
    ),
  ).toHaveLength(2);
});

it.each(["leadership", "entrepreneurship"] as const)(
  "starts the reviewed %s challenge on the learner's existing Quest rails",
  async (key) => {
    results = [
      { data: null },
      { data: null },
      { data: { id: "template" } },
      { data: { id: "new" } },
    ];
    await expect(
      startBuilderStarter(key, { message: "" }, new FormData()),
    ).rejects.toThrow("/real-quests/new");
    expect(calls).toContainEqual([
      "insert",
      expect.objectContaining({
        user_id: "owner",
        source: "reviewed",
        challenge: findCuratedStarter(key)?.challenge,
      }),
    ]);
  },
);

it("starts a later-level Real Quest without requiring a previous level or a City step", async () => {
  results = [
    { data: null },
    { data: { id: "template" } },
    { data: { id: "new" } },
  ];
  const id = "entrepreneurship-trial-compare";
  await expect(
    startBuilderStarter(id, { message: "" }, new FormData()),
  ).rejects.toThrow("/real-quests/new");
  expect(calls).toContainEqual([
    "insert",
    expect.objectContaining({
      user_id: "owner",
      source: "reviewed",
      difficulty: 3,
      challenge: findCuratedStarter(id)?.challenge,
    }),
  ]);
});

it("does not touch the database for an unknown catalogue id", async () => {
  const state = await startBuilderStarter(
    "city-marker",
    { message: "" },
    new FormData(),
  );
  expect(state.message).toContain("isn’t available");
  expect(m.service).not.toHaveBeenCalled();
});
