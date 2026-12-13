import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
const stub = vi.hoisted(() => ({ gallery: vi.fn(), identity: vi.fn() }));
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
vi.mock("@/modules/builder-feed/student-gallery", () => ({
  findStudentGallery: stub.gallery,
}));
vi.mock("@/modules/builder-feed/student-gallery-actions", () => ({
  reportStudentProject: vi.fn(),
}));
import StudentGalleryPage from "./page";
const id = "12345678-1234-4567-8910-000000000001";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
test("signed-out and unauthorized adults never receive gallery clip URLs", async () => {
  stub.identity
    .mockResolvedValueOnce({ user: null })
    .mockResolvedValueOnce({ user: { id: "adult" } });
  stub.gallery.mockResolvedValue(null);
  const params = { searchParams: Promise.resolve({}) };
  await expect(StudentGalleryPage(params)).rejects.toThrow("/login");
  expect(stub.gallery).not.toHaveBeenCalled();
  await expect(StudentGalleryPage(params)).rejects.toThrow("/builder-feed");
});
test("an approved educator watches in a shared gallery but does not get a student posting action", async () => {
  stub.identity.mockResolvedValue({
    user: { id: "educator" },
    profile: { is_minor: false },
  });
  stub.gallery.mockResolvedValue({ ids: [id], more: false });
  render(await StudentGalleryPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("heading", { name: "Student Work" })).toBeVisible();
  expect(screen.getByLabelText("Student build 1")).toHaveAttribute(
    "src",
    "/api/builder-feed/student-clip?draft=" + id,
  );
  expect(screen.getByText("Report this clip")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Post a project" })).toBeNull();
});
test("an eligible student goes straight to their project without an invite", async () => {
  stub.identity.mockResolvedValue({
    user: { id: "student" },
    profile: { is_minor: true },
  });
  stub.gallery.mockResolvedValue({ ids: [], more: true });
  render(
    await StudentGalleryPage({
      searchParams: Promise.resolve({ offset: "8" }),
    }),
  );
  expect(screen.getByRole("link", { name: "Post a project" })).toHaveAttribute(
    "href",
    "/builder-feed/projects",
  );
  expect(screen.getByRole("link", { name: "Next projects" })).toHaveAttribute(
    "href",
    "/builder-feed/gallery?offset=16",
  );
  expect(screen.queryByText(/invite|one-use code/i)).toBeNull();
});
