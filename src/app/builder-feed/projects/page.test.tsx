import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const stub = vi.hoisted(() => ({
  enabled: vi.fn(),
  identity: vi.fn(),
  drafts: vi.fn(),
  peers: vi.fn(),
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
vi.mock("@/modules/builder-feed/student-peer", () => ({
  loadStudentPeerState: stub.peers,
}));
vi.mock("@/modules/builder-feed/student-draft-actions", () => ({
  removeStudentDraft: vi.fn(),
  removeStudentClip: vi.fn(),
  saveStudentDraft: vi.fn(),
}));
vi.mock("@/modules/builder-feed/student-peer-actions", () => ({
  reportStudentProject: vi.fn(),
  shareStudentProject: vi.fn(),
  updateStudentPeerGrant: vi.fn(),
}));
vi.mock("./peer-code", () => ({ PeerCode: () => <div>Pairing code</div> }));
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
  stub.peers.mockResolvedValue(null);
  await expect(StudentProjectsPage(params)).rejects.toThrow("/login");
  expect(stub.drafts).not.toHaveBeenCalled();
  await expect(StudentProjectsPage(params)).rejects.toThrow("/builder-feed");
});
test("a pending invitation never embeds the clip before acceptance", async () => {
  stub.enabled.mockReturnValue(true);
  stub.identity.mockResolvedValue({ user: { id: "test" } });
  stub.drafts.mockResolvedValue({
    allowed: true,
    has_saved: false,
    drafts: [],
  });
  stub.peers.mockResolvedValue({
    allowed: true,
    pending: ["invite"],
    received: [],
    outgoing: [],
  });
  render(await StudentProjectsPage(params));
  expect(screen.getByRole("heading", { name: "Shared clips" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Accept clip" })).toBeVisible();
  expect(screen.queryByLabelText("Project shared with you")).toBeNull();
});
test("accepted clips use the authenticated in-app route with a report and revoke option", async () => {
  stub.enabled.mockReturnValue(true);
  stub.identity.mockResolvedValue({ user: { id: "test" } });
  stub.drafts.mockResolvedValue({
    allowed: true,
    has_saved: false,
    drafts: [],
  });
  stub.peers.mockResolvedValue({
    allowed: true,
    pending: [],
    received: [{ id: "invite", draft: clipId }],
    outgoing: [],
  });
  render(await StudentProjectsPage(params));
  expect(screen.getByLabelText("Project shared with you")).toHaveAttribute(
    "src",
    "/api/builder-feed/student-clip?draft=" + clipId,
  );
  expect(
    screen.getByRole("button", { name: "Remove shared clip" }),
  ).toBeVisible();
  expect(screen.getByText("Report this clip")).toBeVisible();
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
  stub.peers.mockResolvedValue({
    allowed: true,
    received: [],
    pending: [],
    outgoing: [],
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
