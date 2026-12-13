import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(url);
  },
}));
vi.mock("@/modules/builder-feed/student-draft-actions", () => ({
  removeStudentDraft: vi.fn(),
  removeStudentClip: vi.fn(),
  saveStudentDraft: vi.fn(),
}));
vi.mock("@/modules/builder-feed/student-gallery-actions", () => ({
  shareStudentProject: vi.fn(),
}));
vi.mock("../composer", () => ({
  Composer: () => <div>Shared clip composer</div>,
}));

import LegacyProjects from "./page";
import { ProjectDrafts } from "../project-drafts";
const clipId = "12345678-1234-4567-8910-000000000001";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
test("legacy draft links preserve action feedback on the shared profile", async () => {
  await expect(
    LegacyProjects({ searchParams: Promise.resolve({ result: "saved" }) }),
  ).rejects.toThrow("/builder-feed/profile?result=saved");
});
test("an eligible student can share once to Student Work, without codes or recipient selection", async () => {
  render(
    <ProjectDrafts
      state={{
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
      }}
    />,
  );
  expect(
    screen.getByRole("button", { name: "Share to Builder Feed" }),
  ).toBeVisible();
  expect(screen.getByRole("checkbox")).toBeRequired();
  expect(screen.queryByText(/one-use code|recipient/i)).toBeNull();
});
test("a held clip is not embedded for its owner but remains removable", async () => {
  render(
    <ProjectDrafts
      state={{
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
      }}
    />,
  );
  expect(
    screen.getByText("This clip is hidden. You can remove it."),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Remove private clip" }),
  ).toBeVisible();
  expect(screen.queryByLabelText("Your private project clip")).toBeNull();
});
