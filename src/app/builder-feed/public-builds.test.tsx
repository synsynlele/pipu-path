// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PublicBuilds } from "./public-builds";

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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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

it("uses the reel layout with play and sound controls, not signed-in actions", () => {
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
  expect(
    screen.queryByRole("button", { name: "Comments" }),
  ).not.toBeInTheDocument();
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
  fireEvent.click(screen.getByRole("button", { name: "Load more builds" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Try loading more again" }),
  );
  expect(
    await screen.findByRole("article", { name: older.title }),
  ).toBeVisible();
});
