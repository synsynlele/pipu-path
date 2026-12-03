import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  requireAuthenticatedIdentity: m.auth,
}));
vi.mock("../application/finance-starter", () => ({
  startBuilderStarter: vi.fn(),
}));
import QuestSettingPage from "@/app/real-quests/by-setting/page";

afterEach(cleanup);
beforeEach(() => {
  m.auth.mockResolvedValue({
    user: { id: "test-learner" },
    profile: { age_band: "13_15" },
  });
});

it("lets a signed-in learner pick a setting without revealing all thirty choices", async () => {
  render(await QuestSettingPage({ searchParams: Promise.resolve({}) }));
  expect(
    screen.getByRole("navigation", { name: "Quest settings" }),
  ).toBeVisible();
  expect(screen.getByRole("link", { name: /^Home/ })).toHaveAttribute(
    "href",
    "/real-quests/by-setting?setting=home",
  );
  expect(screen.queryByRole("button", { name: /Start Quest:/ })).toBeNull();
});

it("shows only relevant existing Quest choices with pathway labels", async () => {
  render(
    await QuestSettingPage({
      searchParams: Promise.resolve({ setting: "workspace" }),
    }),
  );
  expect(
    screen.getByRole("link", { name: /^Shop & Workspace/ }),
  ).toHaveAttribute("aria-current", "page");
  expect(
    screen.getByRole("heading", { name: "Shop & Workspace · 14 Quests" }),
  ).toBeVisible();
  expect(
    screen.getByText("Make something in a family workspace easier to find"),
  ).toBeInTheDocument();
  expect(
    screen.getAllByText("Entrepreneurial Intelligence").length,
  ).toBeGreaterThan(0);
  expect(
    screen.queryByText("Make a welcome plan using what is there"),
  ).toBeNull();
});
it("requires a signed-in eligible identity before showing the browse page", async () => {
  m.auth.mockRejectedValue(new Error("AUTH_REQUIRED"));
  await expect(
    QuestSettingPage({ searchParams: Promise.resolve({ setting: "home" }) }),
  ).rejects.toThrow("AUTH_REQUIRED");
});
