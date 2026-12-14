// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import ModerationPage from "./page";

const mock = vi.hoisted(() => ({
  enabled: vi.fn(),
  queue: vi.fn(),
  student: vi.fn(),
}));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  getIdentityState: async () => ({ user: { id: "reviewer" } }),
}));
vi.mock("@/modules/identity/application/auth-actions", () => ({
  signOutAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/modules/builder-feed/contract", () => ({
  feedEnabled: mock.enabled,
}));
vi.mock("@/modules/builder-feed/dal", () => ({
  loadReportQueue: mock.queue,
  loadCommentReportQueue: () => Promise.resolve([]),
}));
vi.mock("@/modules/builder-feed/student-gallery", () => ({
  loadStudentProjectReports: mock.student,
}));
vi.mock("@/modules/builder-feed/student-gallery-actions", () => ({
  reviewStudentProject: vi.fn(),
}));
vi.mock("@/modules/builder-feed/actions", () => ({
  reviewFeedReport: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test("disabled feed and unauthorized review both fail closed", async () => {
  mock.enabled.mockReturnValueOnce(false).mockReturnValueOnce(true);
  mock.queue.mockResolvedValue(null);
  await expect(ModerationPage()).rejects.toThrow("NOT_FOUND");
  expect(mock.queue).not.toHaveBeenCalled();
  await expect(ModerationPage()).rejects.toThrow("NOT_FOUND");
});

test("an authorised reviewer sees a private queue even when empty", async () => {
  mock.enabled.mockReturnValue(true);
  mock.queue.mockResolvedValue([]);
  render(await ModerationPage());
  expect(
    screen.getByRole("heading", { name: "Builder Feed reports" }),
  ).toBeVisible();
  expect(screen.getByText("No open video reports.")).toBeVisible();
});

test("assigned reviewers see the reported clip and review actions", async () => {
  mock.enabled.mockReturnValue(true);
  mock.queue.mockResolvedValue([]);
  mock.student.mockResolvedValue([
    { id: "a1", draft: "p1", reason: "private_info" },
  ]);
  render(await ModerationPage({ searchParams: Promise.resolve({}) }));
  expect(
    screen.getByRole("heading", { name: "Student project reports" }),
  ).toBeVisible();
  expect(screen.getByText("Personal information")).toBeVisible();
  expect(screen.getByRole("button", { name: "Hide clip" })).toBeVisible();
});
