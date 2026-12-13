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
  identity: vi.fn(),
  projects: vi.fn(),
  postingSettings: vi.fn(),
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
  isStudentSharingAge: (age: string) => age === "16_17",
}));
vi.mock("@/modules/builder-feed/welcome", () => ({
  publicWelcomeEnabled: () => true,
}));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  getIdentityState: state.identity,
}));
vi.mock("@/modules/builder-feed/student-drafts", () => ({
  loadStudentDrafts: state.projects,
}));
vi.mock("@/modules/builder-feed/dal", () => ({
  hasBuilderAccess: state.access,
  loadPublicPostingSettings: state.postingSettings,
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
  state.identity.mockResolvedValue({
    user: { id: "adult" },
    profile: { is_minor: false },
  });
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

test("signed-in students retain the Feed tab while sharing is pending", async () => {
  state.enabled.mockReturnValue(true);
  state.identity.mockResolvedValue({
    user: { id: "student" },
    profile: { is_minor: true, age_band: "16_17" },
  });
  state.projects.mockResolvedValue(null);
  render(await RealQuestsLayout({ children: <p>Quest</p> }));
  expect(screen.getByRole("link", { name: "Feed" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute(
    "href",
    "/builder-feed/profile",
  );
  expect(screen.getByRole("button", { name: "Post a build" })).toBeVisible();
  expect(state.access).toHaveBeenCalledOnce();
});

test("verified builders use the shared composer from Quests", async () => {
  state.enabled.mockReturnValue(true);
  state.identity.mockResolvedValue({
    user: { id: "student" },
    profile: { is_minor: true },
  });
  state.access.mockResolvedValue(true);
  state.postingSettings.mockResolvedValue({ can_share: false });
  render(await RealQuestsLayout({ children: <p>Quest</p> }));
  expect(screen.getByRole("button", { name: "Post a build" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Profile" })).toBeVisible();
  expect(state.projects).not.toHaveBeenCalled();
  expect(state.postingSettings).toHaveBeenCalledOnce();
});
