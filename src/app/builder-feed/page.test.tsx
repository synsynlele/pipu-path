// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import BuilderFeed from "./page";

const stub = vi.hoisted(() => ({
  gallery: vi.fn(),
  drafts: vi.fn(),
  adult: vi.fn(),
  identity: vi.fn(),
}));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  getIdentityState: stub.identity,
}));
vi.mock("@/modules/builder-feed/contract", () => ({ feedEnabled: () => true }));
vi.mock("@/modules/builder-feed/welcome", () => ({
  publicWelcomeEnabled: () => false,
  loadPublicWelcomePage: async () => ({ clips: [], next: null }),
}));
vi.mock("@/modules/builder-feed/dal", () => ({
  loadBuilderFeed: stub.adult,
  builderFeedJoinAvailable: async () => false,
}));
vi.mock("@/modules/builder-feed/student-gallery", () => ({
  findStudentGallery: stub.gallery,
}));
vi.mock("@/modules/builder-feed/student-drafts", () => ({
  loadStudentDrafts: stub.drafts,
}));
vi.mock("@/modules/builder-feed/student-gallery-actions", () => ({
  reportStudentProject: vi.fn(),
}));
vi.mock("@/components/brand/brand-mark", () => ({ BrandMark: () => null }));
vi.mock("@/components/navigation/sign-out-form", () => ({
  SignOutForm: () => null,
}));
vi.mock("./public-builds", () => ({
  PublicBuilds: () => <p>Public builds</p>,
}));
vi.mock("./screen", () => ({
  PostCard: () => <article aria-label="Adult build" />,
}));
vi.mock("./navigation", () => ({
  FeedNavigation: ({
    canUseAdultTools,
    canPostProject,
  }: {
    canUseAdultTools: boolean;
    canPostProject: boolean;
  }) => (
    <div>
      {canUseAdultTools ? "Adult navigation" : null}
      {canPostProject ? "Project posting" : null}
    </div>
  ),
}));
vi.mock("./activity", () => ({}));
vi.mock("./join", () => ({}));
vi.mock("./search", () => ({}));
beforeEach(() => {
  vi.clearAllMocks();
  stub.adult.mockResolvedValue({ access: false, posts: [] });
  stub.gallery.mockResolvedValue(null);
  stub.drafts.mockResolvedValue(null);
  stub.identity.mockResolvedValue({
    user: { id: "actor" },
    profile: { is_minor: false },
  });
});
afterEach(cleanup);
const id = "a18a9391-c480-4f12-9ff6-67322363bdf0";
async function show() {
  render(await BuilderFeed({ searchParams: Promise.resolve({}) }));
}
test("a posting-eligible student discovers and posts in the regular Feed without adult tools", async () => {
  stub.identity.mockResolvedValue({
    user: { id: "actor" },
    profile: { is_minor: true },
  });
  stub.drafts.mockResolvedValue({ allowed: true });
  stub.gallery.mockResolvedValue({ ids: [id], more: true });
  await show();
  expect(
    screen.getByRole("article", { name: "Student project" }),
  ).toBeVisible();
  expect(screen.getByText("Project posting")).toBeVisible();
  expect(screen.queryByText("Adult navigation")).toBeNull();
  expect(screen.getByRole("link", { name: "More builds" })).toHaveAttribute(
    "href",
    "/builder-feed?tab=discover&offset=8",
  );
  expect(screen.queryByRole("link", { name: "Student Work" })).toBeNull();
});
test("approved educator sees student clips alongside adult posts with no student posting action", async () => {
  stub.adult.mockResolvedValue({
    access: true,
    posts: [{ id: "adult", author: "another" }],
  });
  stub.gallery.mockResolvedValue({ ids: [id], more: false });
  await show();
  expect(
    screen.getByRole("article", { name: "Student project" }),
  ).toBeVisible();
  expect(screen.getByRole("article", { name: "Adult build" })).toBeVisible();
  expect(screen.queryByText("Project posting")).toBeNull();
});
test("ordinary adults retain their Feed but see no student cards without scoped access", async () => {
  stub.adult.mockResolvedValue({
    access: true,
    posts: [{ id: "adult", author: "another" }],
  });
  await show();
  expect(screen.getByRole("article", { name: "Adult build" })).toBeVisible();
  expect(screen.queryByRole("article", { name: "Student project" })).toBeNull();
});
test("signed-out feed never queries or embeds student video", async () => {
  stub.identity.mockResolvedValue({ user: null });
  await show();
  expect(stub.gallery).not.toHaveBeenCalled();
  expect(screen.getByText("Public builds")).toBeVisible();
  expect(screen.queryByRole("article", { name: "Student project" })).toBeNull();
});
