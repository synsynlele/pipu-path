// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { StudentProjectCard } from "./student-project-card";

vi.mock("@/modules/builder-feed/student-gallery-actions", () => ({
  reportStudentProject: vi.fn(),
}));

test("student cards use only authenticated app playback and do not show identity or social tools", () => {
  render(<StudentProjectCard id="a18a9391-c480-4f12-9ff6-67322363bdf0" />);
  expect(screen.getByLabelText("Project video")).toHaveAttribute(
    "src",
    "/api/builder-feed/student-clip?draft=a18a9391-c480-4f12-9ff6-67322363bdf0",
  );
  expect(screen.getByText("Report this clip")).toBeVisible();
  expect(screen.getByText("Not a build")).toHaveAttribute("value", "other");
  expect(screen.queryByRole("link")).toBeNull();
});
