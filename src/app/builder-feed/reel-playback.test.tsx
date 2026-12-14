// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PostCard } from "./screen";

vi.mock("@/modules/builder-feed/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const clip = {
  id: "a40bf9ad-242d-48b2-b472-2ef267cedc9e",
  title: "Build",
  src: "https://test.invalid/clip",
};
let viewport: IntersectionObserverCallback;
let motion = false;
let paused = true;
let visibleRatio = 0;

beforeEach(() => {
  motion = false;
  paused = true;
  visibleRatio = 0;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return new DOMRect(
        0,
        this.matches("article") ? 100 * (visibleRatio - 1) : 0,
        100,
        100,
      );
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        viewport = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return motion;
    },
  }));
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(
    () => paused,
  );
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async () => {
    paused = false;
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {
    paused = true;
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function intersect(ratio: number) {
  visibleRatio = ratio;
  await act(async () =>
    viewport(
      [{ intersectionRatio: ratio } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    ),
  );
}

it("plays a visible reel, pauses when it leaves view, and respects an intentional pause", async () => {
  render(
    <section data-feed-scroll>
      <PostCard post={clip} mine={false} audience="public" feedPlayback />
    </section>,
  );
  const media = screen.getByLabelText(clip.title, { selector: "video" });
  await intersect(1);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  await intersect(0.3);
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  paused = false;
  fireEvent.play(media);
  fireEvent.click(screen.getByRole("button", { name: "Pause video" }));
  paused = true;
  await intersect(1);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  fireEvent.pause(media);
  fireEvent.click(screen.getByRole("button", { name: "Play video" }));
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
});

it("does not autoplay with reduced motion and offers manual retry for a failed video", async () => {
  motion = true;
  vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(
    new Error("not allowed"),
  );
  render(<PostCard post={clip} mine={false} audience="public" feedPlayback />);
  await intersect(1);
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Play video" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Couldn’t play");
  fireEvent.click(screen.getByRole("button", { name: "Play video" }));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("plays once, advances after ending, and restarts on return", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  render(
    <section data-feed-scroll>
      <PostCard post={clip} mine={false} audience="public" feedPlayback />
      <article data-testid="next" data-playable />
    </section>,
  );
  const next = screen.getByTestId("next");
  next.scrollIntoView = vi.fn();
  const media = screen.getByLabelText(clip.title, {
    selector: "video",
  }) as HTMLVideoElement;
  await intersect(1);
  media.currentTime = 3;
  motion = true;
  fireEvent.ended(media);
  expect(next.scrollIntoView).not.toHaveBeenCalled();
  motion = false;
  fireEvent.ended(media);
  expect(next.scrollIntoView).toHaveBeenCalledExactlyOnceWith({
    block: "start",
    behavior: "instant",
  });
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  await intersect(0);
  expect(media.currentTime).toBe(0);
  await intersect(1);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
});

it("loops one available clip without a next-page request", async () => {
  render(
    <section data-feed-scroll>
      <PostCard post={clip} mine={false} audience="public" feedPlayback />
    </section>,
  );
  await intersect(1);
  const media = screen.getByLabelText(clip.title, {
    selector: "video",
  }) as HTMLVideoElement;
  media.currentTime = 3;
  fireEvent.ended(media);
  expect(media.currentTime).toBe(0);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
});

it("keeps a playing reel at its current position when comments are opened and its signed URL changes", async () => {
  const reel = (src: string) => (
    <PostCard
      post={{ ...clip, src }}
      mine={false}
      audience="public"
      feedPlayback
    />
  );
  const { rerender } = render(reel(clip.src));
  await intersect(1);
  paused = false;
  const media = screen.getByLabelText(clip.title, {
    selector: "video",
  }) as HTMLVideoElement;
  media.currentTime = 3;
  const dialog = document.querySelector<HTMLDialogElement>(
    'dialog[aria-label="Comments"]',
  )!;
  dialog.showModal = () => {
    dialog.open = true;
  };
  const pause = vi.mocked(HTMLMediaElement.prototype.pause);
  pause.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Comments" }));
  rerender(reel(clip.src + "?renewed=yes"));
  await intersect(1);
  expect(dialog).toBeVisible();
  expect(screen.getByLabelText(clip.title, { selector: "video" })).toBe(media);
  expect(media.getAttribute("src")).toBe(clip.src);
  expect(media.currentTime).toBe(3);
  expect(pause).not.toHaveBeenCalled();
});

it("prepares one upcoming reel and shows a loading label until the first frame", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(2);
  render(
    <section data-feed-scroll>
      <PostCard post={clip} mine={false} audience="public" feedPlayback />
      <article data-playable>
        <video data-testid="next-media" preload="none" />
      </article>
      <article data-playable>
        <video data-testid="later-media" preload="none" />
      </article>
    </section>,
  );
  expect(screen.getByText("Loading video…")).toBeVisible();
  await intersect(1);
  expect(screen.getByTestId("next-media")).toHaveAttribute("preload", "auto");
  expect(screen.getByTestId("later-media")).toHaveAttribute("preload", "none");
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  fireEvent.loadedData(
    screen.getByLabelText(clip.title, { selector: "video" }),
  );
  expect(screen.queryByText("Loading video…")).toBeNull();
  await intersect(0);
  expect(screen.getByTestId("next-media")).toHaveAttribute("preload", "none");
});

it("autoplays when a short desktop window is filled by a taller reel", async () => {
  vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(
    function (this: HTMLElement) {
      return new DOMRect(0, 0, 600, this.matches("article") ? 800 : 500);
    },
  );
  render(
    <section data-feed-scroll>
      <PostCard post={clip} mine={false} audience="public" feedPlayback />
    </section>,
  );
  await intersect(0.625);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce();
});

it("lets desktop viewers navigate in both directions past non-video cards", () => {
  render(
    <section data-feed-scroll>
      <article data-testid="previous" data-playable tabIndex={-1} />
      <PostCard post={clip} mine={false} audience="public" feedPlayback />
      <article />
      <article data-testid="next" data-playable tabIndex={-1} />
    </section>,
  );
  const next = screen.getByTestId("next");
  const previous = screen.getByTestId("previous");
  next.scrollIntoView = vi.fn();
  previous.scrollIntoView = vi.fn();
  fireEvent.click(screen.getByRole("button", { name: "Next video" }));
  expect(next.scrollIntoView).toHaveBeenCalledOnce();
  expect(next).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("article", { name: clip.title }), {
    key: "ArrowUp",
  });
  expect(previous.scrollIntoView).toHaveBeenCalledOnce();
  expect(previous).toHaveFocus();
});

it("toggles playback on the reel surface and leaves its controls independent", async () => {
  render(
    <section data-feed-scroll>
      <PostCard post={clip} mine={false} audience="public" feedPlayback />
    </section>,
  );
  const media = screen.getByLabelText(clip.title, { selector: "video" });
  await intersect(1);
  const pause = vi.mocked(HTMLMediaElement.prototype.pause);
  const play = vi.mocked(HTMLMediaElement.prototype.play);
  pause.mockClear();
  play.mockClear();

  fireEvent.click(media);
  expect(pause).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("heading", { name: clip.title }));
  expect(play).toHaveBeenCalledOnce();

  fireEvent.play(media);
  fireEvent.click(screen.getByRole("button", { name: "Turn sound on" }));
  expect(pause).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Mute video" }));
  fireEvent.click(screen.getByRole("button", { name: "Pause video" }));
  expect(pause).toHaveBeenCalledTimes(2);
  expect(play).toHaveBeenCalledOnce();
});
