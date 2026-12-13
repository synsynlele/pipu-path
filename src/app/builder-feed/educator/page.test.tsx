import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
const stub = vi.hoisted(() => ({ state: vi.fn(), identity: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(url);
  },
}));
vi.mock("@/modules/builder-feed/contract", () => ({ feedEnabled: () => true }));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  getIdentityState: stub.identity,
}));
vi.mock("@/modules/builder-feed/student-gallery-operator", () => ({
  getEducatorAccess: stub.state,
}));
vi.mock("@/modules/builder-feed/student-gallery-operator-actions", () => ({
  requestEducatorAccess: vi.fn(),
}));
import EducatorAccessPage from "./page";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
test("an adult opts in on their own account and never uploads evidence", async () => {
  stub.identity.mockResolvedValue({ user: { id: "educator" } });
  stub.state.mockResolvedValue({ open: true, status: "not_requested" });
  render(await EducatorAccessPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("checkbox")).toBeRequired();
  expect(
    screen.getByRole("button", { name: "Request educator access" }),
  ).toBeVisible();
  expect(document.querySelector("input[type=file]")).toBeNull();
  expect(screen.queryByRole("link", { name: "Open Student Work" })).toBeNull();
});
test("an approved educator has a self-withdrawal option even when intake is off", async () => {
  stub.identity.mockResolvedValue({ user: { id: "educator" } });
  stub.state.mockResolvedValue({ open: false, status: "approved" });
  render(await EducatorAccessPage({ searchParams: Promise.resolve({}) }));
  expect(
    screen.getByRole("button", { name: "Withdraw educator access" }),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Open Student Work" }),
  ).toHaveAttribute("href", "/builder-feed/gallery");
});
