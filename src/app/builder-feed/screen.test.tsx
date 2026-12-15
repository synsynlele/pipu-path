// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import {
  BuilderAvatar,
  FollowProfile,
  PostCard,
  ProfileEditor,
  ProfilePosts,
} from "./screen";

const mocks = vi.hoisted(() => ({
  change: vi.fn(),
  refresh: vi.fn(),
  follow: vi.fn(),
  save: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/modules/builder-feed/actions", () => ({
  changeFeed: mocks.change,
  followFeedProfile: mocks.follow,
  saveFeedProfile: mocks.save,
  publishClip: vi.fn(),
  reserveClip: vi.fn(),
}));
vi.mock("@/modules/builder-feed/student-draft-actions", () => ({}));
vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({ storage: { from: vi.fn() } }),
}));
const post = {
  id: "55555555-5555-4555-8555-555555555555",
  author: "11111111-1111-4111-8111-111111111111",
  handle: "ada",
  title: "Repairing a fan",
  caption: "Here is what I changed.",
  liked: false,
  following: false,
  reposted: false,
  reshared_by: null,
  likes: 1,
  views: 2,
  src: null,
};
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test("follow and unfollow with a confirmed backend result", async () => {
  mocks.change.mockResolvedValue(true);
  render(<PostCard post={post} mine={false} />);
  const u = userEvent.setup();
  await u.click(screen.getByRole("button", { name: "Follow" }));
  expect(
    await screen.findByRole("button", { name: "Following" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(mocks.change).toHaveBeenLastCalledWith(
    expect.objectContaining({ kind: "follow", enabled: true, id: post.id }),
  );
  await u.click(screen.getByRole("button", { name: "Following" }));
  expect(await screen.findByRole("button", { name: "Follow" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(mocks.change).toHaveBeenLastCalledWith(
    expect.objectContaining({ kind: "follow", enabled: false, id: post.id }),
  );
});

test("a failed follow does not pretend it worked, and trying a build links to Real Quests", async () => {
  mocks.change.mockResolvedValue(false);
  render(<PostCard post={post} mine={false} />);
  await userEvent.setup().click(screen.getByRole("button", { name: "Follow" }));
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("Couldn’t save"),
  );
  expect(screen.getByRole("button", { name: "Follow" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(
    screen.getByRole("link", { name: "Try my own version" }),
  ).toHaveAttribute("href", `/real-quests?inspiration=${post.id}`);
  expect(
    screen.queryByRole("button", { name: "Message" }),
  ).not.toBeInTheDocument();
});

test("repost feedback stays on the highlighted button with no success banner", async () => {
  mocks.change.mockResolvedValue(true);
  render(<PostCard post={post} mine={false} />);
  const u = userEvent.setup();
  await u.click(screen.getByRole("button", { name: "Repost" }));
  expect(
    await screen.findByRole("button", { name: "Undo repost" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  await u.click(screen.getByRole("button", { name: "Undo repost" }));
  expect(await screen.findByRole("button", { name: "Repost" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("counts a new view once and never writes for an already-counted clip", () => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false })),
  );
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  mocks.change.mockResolvedValue(true);
  for (const viewed of [false, true]) {
    mocks.change.mockClear();
    const { unmount } = render(
      <PostCard post={{ ...post, src: "/sample.mp4", viewed }} mine={false} />,
    );
    const video = screen.getByLabelText(post.title, { selector: "video" });
    expect(video).toHaveAttribute("preload", "none");
    Object.defineProperty(video, "currentTime", {
      value: 4,
      configurable: true,
    });
    fireEvent.timeUpdate(video);
    fireEvent.timeUpdate(video);
    expect(mocks.change).toHaveBeenCalledTimes(viewed ? 0 : 1);
    unmount();
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("the speaker choice carries to the next clip and muting it mutes the whole feed", async () => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false })),
  );
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  try {
    const first = render(
      <PostCard post={{ ...post, src: "/first.mp4" }} mine={false} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Turn sound on" }));
    expect(
      screen.getByLabelText(post.title, { selector: "video" }),
    ).toHaveProperty("muted", false);

    const secondTitle = "Second build";
    render(
      <PostCard
        post={{ ...post, title: secondTitle, src: "/second.mp4" }}
        mine={false}
      />,
    );
    expect(
      screen.getByLabelText(secondTitle, { selector: "video" }),
    ).toHaveProperty("muted", false);
    await user.click(screen.getAllByRole("button", { name: "Mute video" })[1]);
    expect(
      screen.getByLabelText(post.title, { selector: "video" }),
    ).toHaveProperty("muted", true);
    expect(
      screen.getByLabelText(secondTitle, { selector: "video" }),
    ).toHaveProperty("muted", true);
    first.unmount();
    expect(screen.getByRole("button", { name: "Turn sound on" })).toBeVisible();
  } finally {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

test("shows visible comment counts, including zero, in the video rail", () => {
  const { rerender } = render(
    <PostCard post={{ ...post, comment_count: 0 }} mine={false} />,
  );
  expect(
    screen.getByRole("button", { name: "Comments, 0 comments" }),
  ).toHaveTextContent("0");
  rerender(<PostCard post={{ ...post, comment_count: 1 }} mine={false} />);
  expect(
    screen.getByRole("button", { name: "Comments, 1 comment" }),
  ).toHaveTextContent("1");
  rerender(<PostCard post={{ ...post, comment_count: 32 }} mine />);
  expect(
    screen.getByRole("button", { name: "Comments, 32 comments" }),
  ).toHaveTextContent("32");
});

test("another builder’s profile follows by creator ID even without a post", async () => {
  const user = userEvent.setup();
  mocks.follow.mockResolvedValue(true);
  render(<FollowProfile builder={post.author} following={false} />);
  await user.click(screen.getByRole("button", { name: "Follow" }));
  expect(mocks.follow).toHaveBeenLastCalledWith(post.author, true);
  expect(
    await screen.findByRole("button", { name: "Unfollow" }),
  ).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("button", { name: "Unfollow" }));
  expect(mocks.follow).toHaveBeenLastCalledWith(post.author, false);
  expect(await screen.findByRole("button", { name: "Follow" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("profile editor saves the Feed handle and bio, and reports a duplicate", async () => {
  const user = userEvent.setup();
  mocks.save.mockResolvedValueOnce("taken").mockResolvedValueOnce("saved");
  render(
    <ProfileEditor
      card={{
        id: post.author,
        handle: "ada",
        name: "Ada",
        photo: false,
        avatar: null,
      }}
      bio=""
    />,
  );
  await user.click(screen.getByText("Edit Profile"));
  const handle = screen.getByLabelText("Feed @username");
  await user.clear(handle);
  await user.type(handle, "ada_builds");
  await user.type(screen.getByLabelText("Short bio"), "I build better fans.");
  await user.click(screen.getByRole("button", { name: "Save profile" }));
  expect(await screen.findByRole("status")).toHaveTextContent("taken");
  expect(mocks.save).toHaveBeenLastCalledWith({
    name: "Ada",
    photo: false,
    handle: "ada_builds",
    bio: "I build better fans.",
  });
  await user.click(screen.getByRole("button", { name: "Save profile" }));
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("Feed profile saved"),
  );
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});

test("profile video cards show view numbers to the owner only", () => {
  const { rerender } = render(<ProfilePosts posts={[post]} />);
  expect(screen.queryByText("2 views")).not.toBeInTheDocument();
  rerender(<ProfilePosts posts={[post]} showViews />);
  expect(screen.getByText("2 views")).toBeVisible();
  expect(
    screen.getByRole("link", { name: /^Repairing a fan$/ }),
  ).toHaveAccessibleDescription("2 views");
  rerender(<ProfilePosts posts={[{ ...post, views: 0 }]} showViews />);
  expect(screen.getByText("0 views")).toBeVisible();
});

test("caption tags link exact handles without turning email addresses into tags", () => {
  render(
    <PostCard
      post={{ ...post, caption: "Thanks @Builder_One. Contact me@example.com" }}
      mine={false}
    />,
  );
  expect(screen.getByRole("link", { name: "@Builder_One" })).toHaveAttribute(
    "href",
    "/builder-feed/mention/builder_one",
  );
  expect(
    screen.queryByRole("link", { name: "@example" }),
  ).not.toBeInTheDocument();
});

test("only a large avatar with a visible photo opens a profile picture preview", async () => {
  const card = { name: "Ada", avatar: "https://test.invalid/avatar" };
  const { rerender } = render(<BuilderAvatar fallback="Ada" large />);
  expect(
    screen.queryByRole("button", { name: "View profile picture" }),
  ).toBeNull();
  rerender(<BuilderAvatar card={card} fallback="Ada" large />);
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => {
    dialog.open = true;
  };
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "View profile picture" }));
  expect(screen.getByRole("dialog", { name: "Profile picture" })).toBeVisible();
  expect(
    screen.getByRole("img", { name: "Profile picture of Ada" }),
  ).toHaveAttribute("src", card.avatar);
  expect(screen.getByRole("button", { name: "Close" })).toBeVisible();
});
