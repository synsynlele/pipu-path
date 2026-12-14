// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import BuilderFeed from "./page";
import {
  discoveryWindow,
  mixDiscoveryPage,
} from "@/modules/builder-feed/feed-order";

const stub = vi.hoisted(() => ({
  gallery: vi.fn(),
  drafts: vi.fn(),
  adult: vi.fn(),
  canReview: vi.fn(),
  adminRole: vi.fn(),
  identity: vi.fn(),
  canSearch: vi.fn(),
  searchProjects: vi.fn(),
  canFocus: vi.fn(),
  welcome: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("Not found");
  }),
}));
vi.mock("@/modules/admin/infrastructure/admin-dal", () => ({
  getCurrentPlatformAdminRole: stub.adminRole,
}));
vi.mock("next/navigation", () => ({
  notFound: stub.notFound,
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  getIdentityState: stub.identity,
}));
vi.mock("@/modules/builder-feed/contract", async (loadActual) => ({
  ...(await loadActual<typeof import("@/modules/builder-feed/contract")>()),
  feedEnabled: () => true,
}));
vi.mock("@/modules/builder-feed/welcome", () => ({
  publicWelcomeEnabled: () => false,
  loadPublicWelcomePage: stub.welcome,
}));
vi.mock("@/modules/builder-feed/dal", () => ({
  loadBuilderFeed: stub.adult,
  loadBuilderActivity: async () => [],
  hasBuilderAccess: async () => false,
  builderFeedJoinAvailable: async () => false,
}));
vi.mock("@/modules/builder-feed/student-gallery-operator", () => ({
  canOperateStudentWork: stub.canReview,
}));
vi.mock("@/modules/builder-feed/student-gallery", () => ({
  findStudentGallery: stub.gallery,
  canViewStudentGallery: stub.canSearch,
  searchStudentProjects: stub.searchProjects,
  canFocusStudentProject: stub.canFocus,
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
  PublicReels: () => <p>Public reels</p>,
}));
vi.mock("./screen", () => ({
  BuilderAvatar: () => null,
  ProfileEditor: () => null,
  ProfilePosts: () => null,
  PostCard: ({
    post,
    jumpToPost,
    audience,
  }: {
    post: { id: string };
    jumpToPost: boolean;
    audience?: "project" | "public";
  }) => (
    <article
      aria-label={audience === "project" ? "Project clip" : "Adult build"}
      data-post={post.id}
      data-jump={String(jumpToPost)}
    />
  ),
}));
vi.mock("./navigation", () => ({
  FeedNavigation: ({
    canUseFeedTools,
    canStartSharing,
  }: {
    canUseFeedTools: boolean;
    canStartSharing: boolean;
  }) => (
    <div>
      {canUseFeedTools ? "Adult navigation" : null}
      {canStartSharing ? (
        <a href="/builder-feed/student-access">Set up project sharing</a>
      ) : null}
    </div>
  ),
}));
vi.mock("@/modules/builder-feed/student-draft-actions", () => ({
  removeStudentDraft: vi.fn(),
  removeStudentClip: vi.fn(),
  saveStudentDraft: vi.fn(),
}));
vi.mock("./activity", () => ({ ActivityBell: () => null }));
vi.mock("./join", () => ({}));

beforeEach(() => {
  vi.clearAllMocks();
  stub.welcome.mockResolvedValue({ clips: [], next: null });
  stub.adminRole.mockResolvedValue(null);
  stub.adult.mockResolvedValue({ access: false, posts: [] });
  stub.gallery.mockResolvedValue(null);
  stub.canSearch.mockResolvedValue(false);
  stub.searchProjects.mockResolvedValue([]);
  stub.canFocus.mockResolvedValue(false);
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
test("legacy project access keeps shared clips visible in Discover", async () => {
  stub.identity.mockResolvedValue({
    user: { id: "actor" },
    profile: { is_minor: true },
  });
  stub.drafts.mockResolvedValue({
    allowed: true,
    clips_allowed: false,
    quick_clips_allowed: true,
  });
  stub.gallery.mockResolvedValue({ ids: [id], more: true });
  await show();
  expect(screen.getByRole("article", { name: "Project clip" })).toBeVisible();
  expect(screen.queryByText("Project posting")).not.toBeInTheDocument();
  expect(screen.queryByText("Adult navigation")).toBeNull();
  expect(screen.getByRole("link", { name: "Continue feed" })).toHaveAttribute(
    "href",
    "/builder-feed?tab=discover&offset=8&mix=" + discoveryWindow(),
  );
  expect(screen.queryByRole("link", { name: "Student Work" })).toBeNull();
});
test("approved participant sees student clips alongside adult posts with no student posting action", async () => {
  stub.adult.mockResolvedValue({
    access: true,
    posts: [{ id: "adult", author: "another" }],
  });
  stub.gallery.mockResolvedValue({ ids: [id], more: false });
  await show();
  expect(screen.getByRole("article", { name: "Project clip" })).toBeVisible();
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
  expect(screen.queryByRole("article", { name: "Project clip" })).toBeNull();
});
test("signed-out feed never queries or embeds student video", async () => {
  stub.identity.mockResolvedValue({ user: null });
  await show();
  expect(stub.gallery).not.toHaveBeenCalled();
  expect(screen.getByText("Public builds")).toBeVisible();
  expect(screen.queryByRole("article", { name: "Project clip" })).toBeNull();
});

test("regular Search returns exact scoped project links without exposing student profiles", async () => {
  stub.canSearch.mockResolvedValue(true);
  stub.searchProjects.mockResolvedValue([id]);
  render(
    await BuilderFeed({
      searchParams: Promise.resolve({ search: "1", q: "@build_example" }),
    }),
  );
  expect(stub.searchProjects).toHaveBeenCalledWith("@build_example");
  expect(
    screen.getByRole("link", { name: "Watch project clip" }),
  ).toHaveAttribute("href", "/builder-feed?student=" + id);
  expect(screen.queryByRole("link", { name: /build_example/i })).toBeNull();
});
test("direct project link rechecks access and fails closed after it is revoked", async () => {
  const page = () =>
    BuilderFeed({ searchParams: Promise.resolve({ student: id }) });
  await expect(page()).rejects.toThrow("Not found");
  expect(stub.canFocus).toHaveBeenCalledWith(id);
  stub.canFocus.mockResolvedValue(true);
  render(await page());
  expect(screen.getByRole("article", { name: "Project clip" })).toBeVisible();
});
test("regular Search for an unapproved adult does not reach the project query", async () => {
  render(
    await BuilderFeed({
      searchParams: Promise.resolve({ search: "1", q: "@build_example" }),
    }),
  );
  expect(stub.searchProjects).not.toHaveBeenCalled();
});

test("legacy private drafts alone never give access to the ordinary quick-post composer", async () => {
  stub.identity.mockResolvedValue({
    user: { id: "actor" },
    profile: { is_minor: true },
  });
  stub.drafts.mockResolvedValue({
    allowed: true,
    clips_allowed: true,
    quick_clips_allowed: false,
  });
  await show();
  expect(screen.queryByText("Project posting")).toBeNull();
});

test("only Discover mixes ordinary cards and preserves an explicit new-post jump", async () => {
  const posts = ["post-a", "post-b", "post-c", id].map((id, i) => ({
    id,
    author: i === 3 ? "actor" : "someone",
  }));
  const mix = discoveryWindow();
  stub.adult.mockResolvedValue({ access: true, posts, more: true });
  const order = () =>
    screen
      .getAllByRole("article", { name: "Adult build" })
      .map((card) => card.dataset.post);
  await show();
  expect(order()).toEqual(
    mixDiscoveryPage(posts, "actor:" + mix, (post) => ({
      id: post.id,
      creator: post.author,
    })).map((post) => post.id),
  );
  expect(stub.adult).toHaveBeenLastCalledWith(false, 0, null, null);
  cleanup();
  render(
    await BuilderFeed({ searchParams: Promise.resolve({ tab: "following" }) }),
  );
  expect(order()).toEqual(posts.map((post) => post.id));
  expect(screen.getByRole("link", { name: "Continue feed" })).toHaveAttribute(
    "href",
    "/builder-feed?tab=following&offset=8",
  );
  expect(stub.adult).toHaveBeenLastCalledWith(true, 0, null, null);
  cleanup();
  render(await BuilderFeed({ searchParams: Promise.resolve({ posted: id }) }));
  expect(order()).toEqual(posts.map((post) => post.id));
  expect(
    screen.getAllByRole("article", { name: "Adult build" }).at(-1),
  ).toHaveAttribute("data-jump", "true");
});

test("Discover reshuffles, Following restarts in order, and a lone clip needs no navigation", async () => {
  const posts = [id, "b"].map((id) => ({ id, author: "another" }));
  stub.adult.mockResolvedValue({ access: true, posts, more: false });
  const mix = discoveryWindow();
  await show();
  expect(screen.getByRole("link", { name: "Continue feed" })).toHaveAttribute(
    "href",
    "/builder-feed?tab=discover&mix=" + mix + "&cycle=1",
  );
  cleanup();
  render(
    await BuilderFeed({ searchParams: Promise.resolve({ tab: "following" }) }),
  );
  expect(screen.getByRole("link", { name: "Continue feed" })).toHaveAttribute(
    "href",
    "/builder-feed?tab=following&cycle=1",
  );
  cleanup();
  stub.adult.mockResolvedValue({
    access: true,
    posts: [posts[0]],
    more: false,
  });
  await show();
  expect(screen.queryByRole("link", { name: "Continue feed" })).toBeNull();
});

test("a fresh teen sees public builds in the shared Discover feed", async () => {
  stub.welcome.mockResolvedValue({
    clips: [{ id: "public", title: "Public build", src: "/sample.mp4" }],
    next: null,
  });
  stub.identity.mockResolvedValue({
    user: { id: "student" },
    profile: { is_minor: true, age_band: "16_17" },
  });
  render(await BuilderFeed({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("heading", { name: "Builder Feed" })).toBeVisible();
  expect(screen.getByText("Public builds")).toBeVisible();
  expect(screen.getByRole("link", { name: "Discover" })).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Set up project sharing" }),
  ).toHaveAttribute("href", "/builder-feed/student-access");
  expect(screen.getByRole("main")).toHaveAttribute("data-feed-overlay", "true");
  expect(screen.queryByText("Project posting")).not.toBeInTheDocument();
});

test("an adult can use their Profile without builder approval prompts", async () => {
  stub.adult.mockResolvedValue({
    access: true,
    posts: [],
    profile: { name: "Fixture Builder", handle: "fixture_builder" },
  });
  render(await BuilderFeed({ searchParams: Promise.resolve({ mine: "1" }) }));

  expect(
    screen.getByRole("heading", { name: "Fixture Builder" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("link", { name: "Review consent requests" }),
  ).toBeNull();
  expect(screen.queryByRole("link", { name: "Show a real build" })).toBeNull();
  expect(
    screen.queryByRole("link", { name: "Request access to student projects" }),
  ).toBeNull();
});

test("a student with private projects can watch public builds when their Discover is empty", async () => {
  stub.identity.mockResolvedValue({
    user: { id: "student" },
    profile: { is_minor: true, age_band: "16_17" },
  });
  stub.drafts.mockResolvedValue({ allowed: true, quick_clips_allowed: false });
  stub.gallery.mockResolvedValue({ ids: [], more: false });
  stub.welcome.mockResolvedValue({
    clips: [{ id: "public", title: "Public build", src: "/sample.mp4" }],
    next: null,
  });
  await show();

  expect(screen.getByText("Public builds")).toBeVisible();
  expect(screen.getByRole("main")).toHaveAttribute("data-feed-overlay", "true");
  expect(screen.queryByText("Adult navigation")).not.toBeInTheDocument();
  expect(screen.queryByText("Project posting")).not.toBeInTheDocument();
});

test("the shared Profile points students to the same privacy settings and leaves out project drafts", async () => {
  stub.identity.mockResolvedValue({
    user: { id: "student" },
    profile: { is_minor: true, preferred_name: "Fixture Builder" },
  });
  render(await BuilderFeed({ searchParams: Promise.resolve({ mine: "1" }) }));
  expect(
    screen.getByRole("heading", { name: "Fixture Builder" }),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Account and privacy" }),
  ).toHaveAttribute("href", "/account-privacy");
  expect(
    screen.queryByRole("heading", { name: "My project drafts" }),
  ).toBeNull();
  expect(stub.drafts).not.toHaveBeenCalled();
});

test("members see interactive feed posts instead of public previews", async () => {
  stub.welcome.mockResolvedValue({
    clips: [{ id: "public", title: "Public build", src: "/sample.mp4" }],
    next: null,
  });
  stub.adult.mockResolvedValue({
    access: true,
    posts: [{ id, author: "another-builder" }],
  });
  await show();
  expect(screen.queryByText("Public reels")).not.toBeInTheDocument();
  expect(screen.getByRole("article", { name: "Adult build" })).toBeVisible();
});

test("authorised consent reviewers can open Mission Control from their own Profile without Feed membership", async () => {
  stub.canReview.mockResolvedValueOnce(true);
  render(await BuilderFeed({ searchParams: Promise.resolve({ mine: "1" }) }));
  expect(screen.getByRole("link", { name: "Mission Control" })).toHaveAttribute(
    "href",
    "/admin",
  );
  expect(
    screen.queryByRole("link", { name: "Review consent requests" }),
  ).toBeNull();
});

test("only the reviewer's own Profile shows a Mission Control pending dot", async () => {
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue({
    ok: true,
    json: async () => ({ reports: true, consent: true, legacyConsent: false }),
  } as Response);
  try {
    await show();
    expect(request).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Mission Control" })).toBeNull();
    cleanup();
    render(
      await BuilderFeed({ searchParams: Promise.resolve({ builder: id }) }),
    );
    expect(request).not.toHaveBeenCalled();
    cleanup();
    render(await BuilderFeed({ searchParams: Promise.resolve({ mine: "1" }) }));
    expect(
      await screen.findByRole("link", { name: "Mission Control" }),
    ).toHaveAttribute("data-pending", "true");
    expect(screen.queryByRole("link", { name: "Review reports" })).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Review consent requests" }),
    ).toBeNull();
  } finally {
    request.mockRestore();
  }
});
