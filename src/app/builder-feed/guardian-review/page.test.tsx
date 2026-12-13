import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
const stub = vi.hoisted(() => ({ queue: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/modules/builder-feed/contract", () => ({ feedEnabled: () => true }));
vi.mock("@/modules/builder-feed/student-gallery-operator", () => ({
  loadStudentOperatorQueue: stub.queue,
}));
vi.mock("@/modules/builder-feed/student-gallery-operator-actions", () => ({
  decideStudentWorkAccess: vi.fn(),
}));
import StudentWorkOperatorPage from "./page";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
test("no operator queue for a normal viewer", async () => {
  stub.queue.mockResolvedValue(null);
  await expect(
    StudentWorkOperatorPage({ searchParams: Promise.resolve({}) }),
  ).rejects.toThrow("NOT_FOUND");
});
test("pending verification shows only scoped handles and an explicit attestation", async () => {
  stub.queue.mockResolvedValue({
    entries: [
      {
        id: "known-id",
        kind: "guardian",
        requester: "adult",
        student: "learner",
        state: "pending",
        expires: null,
      },
    ],
    more: false,
  });
  render(await StudentWorkOperatorPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText("Linked guardian @adult")).toBeVisible();
  expect(screen.getByText("Young Builder: @learner")).toBeVisible();
  expect(screen.getByRole("checkbox")).toBeRequired();
  expect(
    screen.getByRole("button", { name: "Approve verified request" }),
  ).toBeVisible();
  expect(document.querySelector("input[type=file]")).toBeNull();
});
test("revoke is offered on the approved list, not as a new permission", async () => {
  stub.queue.mockResolvedValue({
    entries: [
      {
        id: "known-id",
        kind: "participant",
        requester: "teacher",
        student: null,
        state: "approved",
        expires: "2027-01-01T00:00:00Z",
      },
    ],
    more: true,
  });
  render(
    await StudentWorkOperatorPage({
      searchParams: Promise.resolve({ state: "approved" }),
    }),
  );
  expect(stub.queue).toHaveBeenCalledWith("approved", 0);
  expect(screen.getByRole("button", { name: "Revoke access" })).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Approve verified request" }),
  ).toBeNull();
  expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
    "href",
    "/builder-feed/guardian-review?state=approved&offset=20",
  );
});
