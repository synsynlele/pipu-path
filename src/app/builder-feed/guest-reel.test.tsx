// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GuestReel } from "./guest-reel";

const clip = { title: "Build", src: "https://test.invalid/clip" };
let viewport: IntersectionObserverCallback;
let motion = false;
let paused = true;

beforeEach(() => {
  motion = false;
  paused = true;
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
  vi.stubGlobal("matchMedia", () => ({ matches: motion }));
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(
    () => paused,
  );
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function intersect(ratio: number) {
  act(() =>
    viewport(
      [{ intersectionRatio: ratio } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    ),
  );
}

it("plays a visible reel, pauses when it leaves view, and respects an intentional pause", () => {
  render(
    <section data-feed-scroll>
      <GuestReel clip={clip} muted toggleSound={vi.fn()} />
    </section>,
  );
  const media = screen.getByLabelText(clip.title, { selector: "video" });
  intersect(1);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  intersect(0.3);
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
  paused = false;
  fireEvent.play(media);
  fireEvent.click(screen.getByRole("button", { name: "Pause video" }));
  paused = true;
  intersect(1);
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
  render(<GuestReel clip={clip} muted toggleSound={vi.fn()} />);
  intersect(1);
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Play video" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Couldn’t play");
  fireEvent.play(screen.getByLabelText(clip.title, { selector: "video" }));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("plays once, advances after ending, and restarts on return", () => {
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  render(
    <section data-feed-scroll>
      <GuestReel clip={clip} muted toggleSound={vi.fn()} />
      <article data-testid="next" data-playable />
    </section>,
  );
  const next = screen.getByTestId("next");
  next.scrollIntoView = vi.fn();
  const media = screen.getByLabelText(clip.title, {
    selector: "video",
  }) as HTMLVideoElement;
  intersect(1);
  media.currentTime = 3;
  motion = true;
  fireEvent.ended(media);
  expect(next.scrollIntoView).not.toHaveBeenCalled();
  motion = false;
  fireEvent.ended(media);
  expect(next.scrollIntoView).toHaveBeenCalledTimes(1);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  intersect(0);
  expect(media.currentTime).toBe(0);
  intersect(1);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
});

it("loops one available clip without a next-page request", () => {
  render(
    <section data-feed-scroll>
      <GuestReel clip={clip} muted toggleSound={vi.fn()} />
    </section>,
  );
  intersect(1);
  const media = screen.getByLabelText(clip.title, {
    selector: "video",
  }) as HTMLVideoElement;
  media.currentTime = 3;
  fireEvent.ended(media);
  expect(media.currentTime).toBe(0);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
});
