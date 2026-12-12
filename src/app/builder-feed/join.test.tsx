// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const mocked = vi.hoisted(() => ({ join: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocked.refresh }),
}));
vi.mock("@/modules/builder-feed/actions", () => ({
  joinBuilderFeed: mocked.join,
}));
import { JoinBuilderFeed } from "./join";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("explains both audiences and requires an explicit choice to join", async () => {
  mocked.join.mockResolvedValue(true);
  render(<JoinBuilderFeed />);
  expect(screen.getByText(/Make public for anyone/)).toBeVisible();
  const submit = screen.getByRole("button", { name: "Join Builder Feed" });
  expect(submit).toBeDisabled();
  fireEvent.submit(submit.closest("form")!);
  expect(mocked.join).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
  fireEvent.click(submit);
  await waitFor(() => expect(mocked.refresh).toHaveBeenCalled());
  expect(mocked.join).toHaveBeenCalledWith("feed-beta-1");
});

it("shows a recoverable error if enrollment closes", async () => {
  mocked.join.mockResolvedValue(false);
  render(<JoinBuilderFeed />);
  fireEvent.click(screen.getByRole("checkbox", { name: /I agree/ }));
  fireEvent.click(screen.getByRole("button", { name: "Join Builder Feed" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn’t confirm",
  );
  expect(mocked.refresh).not.toHaveBeenCalled();
});
