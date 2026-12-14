// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { finishReel } from "./advance-reel";
import { PublicBuilds } from "./public-builds";

vi.mock("@/modules/builder-feed/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const first = {
  id: "a40bf9ad-242d-48b2-b472-2ef267cedc9e",
  title: "First public build",
  src: "https://test.invalid/first",
};
const older = {
  id: "1aa9f350-2a2c-48bc-b6f0-11cdf96856dc",
  title: "Older public build",
  src: "https://test.invalid/older",
};
const cursor = { at: "2026-12-12T12:00:00+00:00", id: first.id };

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("appends older builds without adding links or duplicating the current page", async () => {
  const request = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ clips: [first, older], next: null }),
  });
  vi.stubGlobal("fetch", request);
  render(<PublicBuilds page={{ clips: [first], next: cursor }} mix="20800" />);
  fireEvent.click(screen.getByRole("button", { name: "Load more builds" }));
  expect(
    await screen.findByRole("heading", { name: older.title }),
  ).toBeVisible();
  expect(screen.getAllByRole("heading", { name: first.title })).toHaveLength(1);
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(expect.stringContaining("&mix=20800"), {
    cache: "no-store",
  });
});

it("uses the shared reel while signed out", () => {
  render(<PublicBuilds page={{ clips: [first], next: null }} reels />);
  expect(screen.getByRole("article", { name: first.title })).toBeVisible();
  expect(screen.getByRole("region", { name: "Public builds" })).toHaveAttribute(
    "data-feed-scroll",
  );
  expect(screen.getByRole("button", { name: "Play video" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Turn sound on" }));
  expect(screen.getByRole("button", { name: "Mute video" })).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Post a build" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Comments" })).toBeVisible();
});

it("keeps the guest reel usable when there are no public videos", () => {
  render(<PublicBuilds page={{ clips: [], next: null }} reels />);
  expect(screen.getByText("Public builds will appear here.")).toBeVisible();
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
});

it("offers a retry when loading older reels fails", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ clips: [older], next: null }),
    });
  vi.stubGlobal("fetch", request);
  render(<PublicBuilds page={{ clips: [first], next: cursor }} reels />);
  fireEvent.click(screen.getByRole("button", { name: "Continue feed" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Retry loading videos" }),
  );
  expect(
    await screen.findByRole("article", { name: older.title }),
  ).toBeVisible();
});

it("restarts an exhausted guest feed with a fresh cycle, without duplicate cards", async () => {
  const request = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ clips: [older, first], next: null }),
  });
  vi.stubGlobal("fetch", request);
  render(
    <PublicBuilds
      page={{ clips: [first, older], next: null }}
      reels
      mix="20800"
    />,
  );
  expect(screen.queryByText("See another mix")).not.toBeInTheDocument();
  finishReel(
    screen.getByLabelText(older.title, {
      selector: "video",
    }) as HTMLVideoElement,
  );
  await vi.waitFor(() =>
    expect(screen.getAllByRole("article")[0]).toHaveAccessibleName(older.title),
  );
  expect(screen.getAllByRole("article")).toHaveLength(2);
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/builder-feed/welcome-page?start=1&mix=20800&cycle=1",
    { cache: "no-store" },
  );
});

it("bounds the mounted guest reel window while loading real pages", async () => {
  function items(offset: number) {
    return Array.from({ length: 8 }, (_, i) => ({
      id: `a40bf9ad-242d-48b2-b472-${String(offset + i).padStart(12, "0")}`,
      title: "Build " + (offset + i),
      src: "https://test.invalid/clip",
    }));
  }
  const request = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ clips: items(8), next: cursor }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ clips: items(16), next: cursor }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ clips: items(24), next: null }),
    });
  vi.stubGlobal("fetch", request);
  render(
    <PublicBuilds page={{ clips: items(0), next: cursor }} reels mix="20800" />,
  );
  for (const end of [15, 23, 31]) {
    fireEvent.click(screen.getByRole("button", { name: "Continue feed" }));
    expect(
      await screen.findByRole("article", { name: "Build " + end }),
    ).toBeVisible();
  }
  expect(screen.getAllByRole("article")).toHaveLength(24);
  expect(screen.queryByRole("article", { name: "Build 0" })).toBeNull();
});

it("shows the common action rail on public clips in Discover", () => {
  render(<PublicBuilds page={{ clips: [first], next: null }} reels />);
  expect(screen.getByRole("button", { name: "Like video" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Comments" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Share video" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Views" })).toBeDisabled();
  const dialog = document.querySelector<HTMLDialogElement>(
    'dialog[aria-label="Comments"]',
  )!;
  dialog.showModal = () => {
    dialog.open = true;
  };
  fireEvent.click(screen.getByRole("button", { name: "Comments" }));
  expect(screen.getByRole("dialog", { name: "Comments" })).toHaveTextContent(
    "Comments are unavailable for this video.",
  );
});
