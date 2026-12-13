// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { FeedNavigation } from "./navigation";
import RealQuestsLayout from "../real-quests/layout";

const state = vi.hoisted(() => ({
  path: "/builder-feed",
  push: vi.fn(),
  enabled: vi.fn(),
  access: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => state.path,
  useRouter: () => ({ push: state.push }),
}));
vi.mock("./composer", () => ({
  Composer: () => <button aria-label="Post a build">+</button>,
}));
vi.mock("@/modules/builder-feed/contract", () => ({
  feedEnabled: state.enabled,
}));
vi.mock("@/modules/builder-feed/welcome", () => ({
  publicWelcomeEnabled: () => true,
}));
vi.mock("@/modules/builder-feed/dal", () => ({
  hasBuilderAccess: state.access,
}));
vi.mock("@/modules/real-build/ui/build-shell", () => ({
  BuildShell: ({
    children,
    sharedNavigation,
  }: {
    children: React.ReactNode;
    sharedNavigation?: React.ReactNode;
  }) => (
    <section>
      {children}
      {sharedNavigation ?? <nav aria-label="Existing Quests navigation" />}
    </section>
  ),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test("both shells have the same tab order, with Post in the middle", async () => {
  state.path = "/builder-feed";
  const first = render(<FeedNavigation />);
  const nav = screen.getByRole("navigation", { name: "PipuPath navigation" });
  expect(
    within(nav)
      .getAllByRole("link")
      .map((link) => link.textContent),
  ).toEqual(["Feed", "Quests", "City", "Profile"]);
  expect(
    within(nav).getByRole("button", { name: "Post a build" }).parentElement
      ?.previousElementSibling,
  ).toHaveTextContent("Quests");
  expect(within(nav).getByRole("link", { name: "Feed" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  first.unmount();
  state.path = "/real-quests/finance";
  state.enabled.mockReturnValue(true);
  state.access.mockResolvedValue(true);
  render(await RealQuestsLayout({ children: <p>Quest</p> }));
  expect(screen.getByRole("link", { name: "Quests" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([
    "Feed",
    "Quests",
    "City",
    "Profile",
  ]);
});

test("the existing Quests navigation stays for accounts without access", async () => {
  state.enabled.mockReturnValue(true);
  state.access.mockRejectedValue(new Error("unavailable"));
  render(await RealQuestsLayout({ children: <p>Quest</p> }));
  expect(
    screen.getByRole("navigation", { name: "Existing Quests navigation" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Post a build" }),
  ).not.toBeInTheDocument();
});
