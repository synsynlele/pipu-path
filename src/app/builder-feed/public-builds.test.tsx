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
  render(<PublicBuilds page={{ clips: [first], next: cursor }} />);
  fireEvent.click(screen.getByRole("button", { name: "Load more builds" }));
  expect(
    await screen.findByRole("heading", { name: older.title }),
  ).toBeVisible();
  expect(screen.getAllByRole("heading", { name: first.title })).toHaveLength(1);
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
});
