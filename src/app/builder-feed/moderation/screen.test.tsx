// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ModerationList } from "./screen";

const mock = vi.hoisted(() => ({ review: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mock.refresh }),
}));
vi.mock("@/modules/builder-feed/actions", () => ({
  reviewFeedReport: mock.review,
}));

const report = {
  id: "55555555-5555-4555-8555-555555555555",
  author: "11111111-1111-4111-8111-111111111111",
  title: "Example clip",
  handle: "demo",
  reasons: ["private_info" as const],
  reports: 1,
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

test("empty queue and report details are distinct", () => {
  const { rerender } = render(<ModerationList reports={[]} />);
  expect(screen.getByText("No open video reports.")).toBeVisible();
  rerender(<ModerationList reports={[report]} />);
  expect(screen.getByText("1 report · Private information")).toBeVisible();
  expect(
    screen
      .getByRole("link", { name: "Example clip · @demo" })
      .getAttribute("href"),
  ).toContain("from=moderation");
  rerender(
    <ModerationList
      reports={[
        { ...report, reports: 2, reasons: ["unsafe", "harassment", "other"] },
      ]}
    />,
  );
  expect(
    screen.getByText("2 reports · Unsafe content, Harassment, Other"),
  ).toBeVisible();
});

test("the moderator can keep or hide, cancelling hide does not send anything", async () => {
  mock.review.mockResolvedValue(true);
  const confirm = vi
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  const u = userEvent.setup();
  render(<ModerationList reports={[report]} />);
  await u.click(screen.getByRole("button", { name: "Hide clip" }));
  expect(mock.review).not.toHaveBeenCalled();
  await u.click(screen.getByRole("button", { name: "Keep visible" }));
  expect(
    await screen.findByText("Report reviewed. Content remains visible."),
  ).toBeVisible();
  expect(mock.review).toHaveBeenLastCalledWith(report.id, "retain", "clip");
  await u.click(screen.getByRole("button", { name: "Hide clip" }));
  expect(await screen.findByText("Clip hidden from the feed.")).toBeVisible();
  expect(mock.review).toHaveBeenLastCalledWith(report.id, "remove", "clip");
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(mock.refresh).toHaveBeenCalledTimes(2);
});

test("a rejected review never claims success", async () => {
  mock.review.mockResolvedValue(false);
  render(<ModerationList reports={[report]} />);
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "Keep visible" }));
  expect(
    await screen.findByText("Review could not be saved. Try again."),
  ).toBeVisible();
  expect(mock.refresh).not.toHaveBeenCalled();
});

test("a report on a comment is handled separately from the clip", async () => {
  mock.review.mockResolvedValue(true);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const comment = {
    id: "a5555555-5555-4555-8555-555555555555",
    post: report.id,
    post_author: report.author,
    title: report.title,
    body: "Synthetic reported comment",
    reports: 2,
  };
  render(<ModerationList reports={[report]} comments={[comment]} />);
  expect(screen.getByText(comment.body)).toBeVisible();
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "Hide comment" }));
  expect(await screen.findByText("Comment hidden.")).toBeVisible();
  expect(mock.review).toHaveBeenCalledWith(comment.id, "remove", "comment");
});

test("a moderator's own post explains the independent review requirement", () => {
  render(<ModerationList reports={[report]} reviewer={report.author} />);
  expect(
    screen.getByText(/another moderator reviews the report/),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Keep visible" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Hide clip" })).toBeNull();
  expect(mock.review).not.toHaveBeenCalled();
});
