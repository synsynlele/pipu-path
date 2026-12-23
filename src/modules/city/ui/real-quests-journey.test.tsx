import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
const home = vi.hoisted(() => vi.fn());
const adminRole = vi.hoisted(() => vi.fn());
vi.mock("@/modules/admin/infrastructure/admin-dal", () => ({
  getCurrentPlatformAdminRole: adminRole,
}));
vi.mock("@/modules/real-build/infrastructure/dal", () => ({
  getBuildHome: home,
}));
vi.mock("@/modules/real-build/application/actions", () => ({
  startRealBuild: vi.fn(),
}));
import RealQuestsPage from "@/app/real-quests/page";
afterEach(cleanup);
beforeEach(() => {
  home.mockResolvedValue({ name: "Builder", current: null, history: [] });
  adminRole.mockResolvedValue(null);
});
it("opens compact Quest discovery without a profile or Mission prerequisite", async () => {
  render(await RealQuestsPage({}));
  expect(screen.getByRole("textbox", { name: /what problem/i })).toHaveValue(
    "",
  );
  expect(screen.queryByRole("combobox", { name: /closest topic/i })).toBeNull();
  expect(
    screen.getByRole("button", { name: "Continue →" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Step 1 of 4")).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: /profile|Mission|Discovery/i }),
  ).not.toBeInTheDocument();
});
it("continues the current owned attempt instead of starting another", async () => {
  home.mockResolvedValue({
    name: "Builder",
    current: {
      id: "owned",
      challenge: {
        title: "Make a paper tracker",
        outcome: "Test it with a familiar classmate.",
      },
    },
    history: [],
  });
  render(await RealQuestsPage({}));
  expect(
    screen.getByRole("link", { name: "Continue my Quest →" }),
  ).toHaveAttribute("href", "/real-quests/owned#staged-quest-heading");
  expect(screen.getByText(/Open the guide and pick/)).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Continue →" }),
  ).not.toBeInTheDocument();
});
it("requires authenticated state before exposing personal work", async () => {
  home.mockRejectedValue(new Error("AUTH_REQUIRED"));
  await expect(RealQuestsPage({})).rejects.toThrow("AUTH_REQUIRED");
});

it("preserves Mission Control for an authorized admin only", async () => {
  const first = render(await RealQuestsPage({}));
  expect(
    screen.queryByRole("link", { name: /Open Mission Control/ }),
  ).toBeNull();
  first.unmount();
  adminRole.mockResolvedValue("owner");
  render(await RealQuestsPage({}));
  expect(
    screen.getByRole("link", { name: /Open Mission Control/ }),
  ).toHaveAttribute("href", "/admin");
});
