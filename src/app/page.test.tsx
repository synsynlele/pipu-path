import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import HomePage from "./page";

const state = vi.hoisted(() => ({
  identity: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error("REDIRECT:" + path);
  }),
}));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  getIdentityState: state.identity,
}));
vi.mock("next/navigation", () => ({ redirect: state.redirect }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("welcomes guests with Real Quests and keeps City and Feed optional", async () => {
  state.identity.mockResolvedValue({ user: null });
  vi.stubEnv("BUILDER_FEED_PILOT", "true");
  render(await HomePage());
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "Discover what you carry",
  );
  expect(
    screen.getByRole("link", { name: "Start my first Quest" }),
  ).toHaveAttribute("href", "/signup");
  expect(
    screen.getByRole("link", { name: "See what builders are creating" }),
  ).toHaveAttribute("href", "/builder-feed");
  expect(
    screen.getByRole("link", { name: "Explore the City" }),
  ).toHaveAttribute("href", "/play");
  expect(screen.queryByRole("video")).toBeNull();
});

it("returns signed-in users to the protected Real Quests home", async () => {
  state.identity.mockResolvedValue({ user: { id: "fixture" } });
  await expect(HomePage()).rejects.toThrow("REDIRECT:/real-quests");
});
