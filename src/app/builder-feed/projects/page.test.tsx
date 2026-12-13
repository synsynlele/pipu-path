import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const stub = vi.hoisted(() => ({
  enabled: vi.fn(),
  identity: vi.fn(),
  drafts: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(url);
  },
}));
vi.mock("@/modules/builder-feed/contract", () => ({
  feedEnabled: stub.enabled,
}));
vi.mock("@/modules/identity/infrastructure/identity-dal", () => ({
  getIdentityState: stub.identity,
}));
vi.mock("@/modules/builder-feed/student-drafts", () => ({
  loadStudentDrafts: stub.drafts,
}));
vi.mock("@/modules/builder-feed/student-draft-actions", () => ({
  removeStudentDraft: vi.fn(),
  removeStudentClip: vi.fn(),
  saveStudentDraft: vi.fn(),
}));
vi.mock("@/modules/builder-feed/student-gallery-actions", () => ({
  shareStudentProject: vi.fn(),
}));
vi.mock("./project-clip", () => ({
  ProjectClip: () => <div>Private video upload</div>,
}));

import StudentProjectsPage from "./page";
const params = { searchParams: Promise.resolve({}) };
const clipId = "12345678-1234-4567-8910-000000000001";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
test("guest and unapproved students do not get a private sharing entry", async () => {
  stub.enabled.mockReturnValue(true);
  stub.identity
    .mockResolvedValueOnce({ user: null })
    .mockResolvedValueOnce({ user: { id: "test" } });
  stub.drafts.mockResolvedValue({
    allowed: false,
    has_saved: false,
    drafts: [],
  });
  await expect(StudentProjectsPage(params)).rejects.toThrow("/login");
  expect(stub.drafts).not.toHaveBeenCalled();
  await expect(StudentProjectsPage(params)).rejects.toThrow("/builder-feed");
});
test("an eligible student can share once to Student Work, without codes or recipient selection", async () => {
  stub.enabled.mockReturnValue(true);
  stub.identity.mockResolvedValue({ user: { id: "test" } });
  stub.drafts.mockResolvedValue({
    allowed: true,
    has_saved: true,
    clips_allowed: true,
    gallery_allowed: true,
    drafts: [
      {
        id: clipId,
        title: "Bridge",
        tried: "Folded strips",
        changed: "Added supports",
        has_clip: true,
        gallery_shared: false,
      },
    ],
  });
  render(await StudentProjectsPage(params));
  expect(
    screen.getByRole("link", { name: "Open Student Work" }),
  ).toHaveAttribute("href", "/builder-feed/gallery");
  expect(
    screen.getByRole("button", { name: "Share to Student Work" }),
  ).toBeVisible();
  expect(screen.getByRole("checkbox")).toBeRequired();
  expect(screen.queryByText(/one-use code|recipient/i)).toBeNull();
});
test("a held clip is not embedded for its owner but remains removable", async () => {
  stub.enabled.mockReturnValue(true);
  stub.identity.mockResolvedValue({ user: { id: "test" } });
  stub.drafts.mockResolvedValue({
    allowed: true,
    has_saved: true,
    clips_allowed: true,
    drafts: [
      {
        id: clipId,
        title: "Bridge",
        tried: "Folded strips",
        changed: "Added supports",
        has_clip: false,
        clip_held: true,
      },
    ],
  });
  render(await StudentProjectsPage(params));
  expect(
    screen.getByText("This clip is hidden. You can remove it."),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Remove private clip" }),
  ).toBeVisible();
  expect(screen.queryByLabelText("Your private project clip")).toBeNull();
});
