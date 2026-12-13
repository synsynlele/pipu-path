// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { StudentProjectCard } from "./student-project-card";

vi.mock("@/modules/builder-feed/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

vi.mock("@/modules/builder-feed/student-gallery-actions", () => ({
  reportStudentProject: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("student cards use only authenticated app playback and use the common action rail and keep restricted interactions unavailable", () => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  render(<StudentProjectCard id="a18a9391-c480-4f12-9ff6-67322363bdf0" />);
  expect(screen.getByLabelText("Project video")).toHaveAttribute(
    "src",
    "/api/builder-feed/student-clip?draft=a18a9391-c480-4f12-9ff6-67322363bdf0",
  );
  expect(screen.getByRole("button", { name: "Like video" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Share video" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Comments" })).toBeEnabled();
  fireEvent.click(screen.getByLabelText("More options"));
  expect(screen.getByText("Report this clip")).toBeInTheDocument();
  expect(screen.getByText("Not a build")).toHaveAttribute("value", "other");
  expect(
    screen.getByRole("link", { name: "Try my own version" }),
  ).toHaveAttribute("href", "/real-quests");
});
