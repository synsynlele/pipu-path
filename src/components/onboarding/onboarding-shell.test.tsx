import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OnboardingShell } from "./onboarding-shell";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it("links account setup back to Feed without showing Discovery progress", () => {
  vi.stubEnv("BUILDER_FEED_PILOT", "true");
  render(
    <OnboardingShell
      activeStep={1}
      title="Set up your account"
      description="Add your details."
    >
      <button>Save and continue</button>
    </OnboardingShell>,
  );
  expect(screen.getByRole("link", { name: "Back to Feed" })).toHaveAttribute(
    "href",
    "/builder-feed",
  );
  expect(
    screen.queryByRole("navigation", { name: "Setup sections" }),
  ).toBeNull();
  expect(
    screen.getByRole("button", { name: "Save and continue" }),
  ).toBeVisible();
});

it("shows the current step when a builder opens Discovery", () => {
  vi.stubEnv("BUILDER_FEED_PILOT", "true");
  render(
    <OnboardingShell
      activeStep={2}
      title="Discovery"
      description="Find your starting point."
    >
      <p>Discovery questions</p>
    </OnboardingShell>,
  );
  const sections = screen.getByRole("navigation", { name: "Setup sections" });
  expect(within(sections).getByText("2. Starting point")).toHaveAttribute(
    "aria-current",
    "step",
  );
  expect(within(sections).getByText("3. Your direction")).not.toHaveAttribute(
    "aria-current",
  );
  expect(screen.getByRole("link", { name: "Back to play" })).toHaveAttribute(
    "href",
    "/build/play",
  );
});
