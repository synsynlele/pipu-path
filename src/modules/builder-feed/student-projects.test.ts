import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  serviceRpc: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(path);
  },
}));
vi.mock("./dal", () => ({ feedClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleSupabaseClient: () => ({
    rpc: mocks.serviceRpc,
    storage: { from: () => ({ remove: mocks.remove }) },
  }),
}));

import { loadStudentDraftGuardian, loadStudentDrafts } from "./student-drafts";
import {
  loadStudentPeerState,
  loadStudentProjectReports,
} from "./student-peer";
import {
  removeStudentClip,
  removeStudentDraft,
  requestStudentDraftPermission,
  reserveStudentClip,
  saveStudentDraft,
} from "./student-draft-actions";
import {
  generateStudentPeerCode,
  reportStudentProject,
  reviewStudentProject,
  shareStudentProject,
  updateStudentPeerGrant,
  withdrawStudentPeerPermission,
} from "./student-peer-actions";
import { purgeOwnedStudentClip } from "./student-clip-server";

const owner = "12345678-1234-4567-8910-000000000001";
const id = "12345678-1234-4567-8910-000000000002";
const perm = "12345678-1234-4567-8910-000000000003";
const path = owner + "/" + id;
function form(input: Record<string, string> = {}) {
  const data = new FormData();
  Object.entries(input).forEach(([k, v]) => data.append(k, v));
  return data;
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.rpc.mockResolvedValue({ data: true });
  mocks.serviceRpc.mockResolvedValue({ data: true });
  mocks.remove.mockResolvedValue({ data: [] });
});

describe("student data contracts", () => {
  it("returns only data matching the expected signed-in contract", async () => {
    mocks.rpc
      .mockResolvedValueOnce({
        data: { allowed: true, has_saved: false, drafts: [] },
      })
      .mockResolvedValueOnce({ data: { open: true, requests: [] } })
      .mockResolvedValueOnce({
        data: { allowed: true, received: [], pending: [], outgoing: [] },
      })
      .mockResolvedValueOnce({ data: [{ id, draft: id, reason: "unsafe" }] });
    expect((await loadStudentDrafts(false))?.allowed).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith("builder_feed_student_mine", {
      p_include_drafts: false,
    });
    expect((await loadStudentDraftGuardian())?.open).toBe(true);
    expect((await loadStudentPeerState())?.received).toEqual([]);
    expect((await loadStudentProjectReports())?.[0]?.id).toBe(id);
    mocks.rpc.mockResolvedValue({ data: null, error: "disabled" });
    await expect(loadStudentDrafts()).resolves.toBeNull();
    await expect(loadStudentDraftGuardian()).resolves.toBeNull();
    await expect(loadStudentPeerState()).resolves.toBeNull();
    await expect(loadStudentProjectReports()).resolves.toBeNull();
  });
});

describe("private drafts and clip commands", () => {
  it("validates and trims the student's draft fields", async () => {
    await expect(saveStudentDraft(form())).rejects.toThrow("result=failed");
    expect(mocks.rpc).not.toHaveBeenCalled();
    await expect(
      saveStudentDraft(
        form({ title: "  Bridge ", tried: "Paper", changed: "Folds" }),
      ),
    ).rejects.toThrow("result=saved");
    expect(mocks.rpc).toHaveBeenCalledWith("builder_feed_student_save", {
      p_title: "Bridge",
      p_tried: "Paper",
      p_changed: "Folds",
    });
    mocks.rpc.mockResolvedValue({ data: false });
    await expect(
      saveStudentDraft(
        form({ title: "Bridge", tried: "Paper", changed: "Folds" }),
      ),
    ).rejects.toThrow("result=failed");
  });
  it("recognises the purpose-specific guardian action and checks acknowledgement", async () => {
    await expect(
      requestStudentDraftPermission(form({ link: id, command: "request" })),
    ).rejects.toThrow("drafts=failed");
    await expect(
      requestStudentDraftPermission(
        form({ link: id, command: "request", acceptance: "on" }),
      ),
    ).rejects.toThrow("drafts=requested");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "builder_feed_student_guardian_request",
      {
        p_link: id,
        p_action: "request",
        p_notice: "student-private-drafts-v1",
      },
    );
    await expect(
      requestStudentDraftPermission(form({ link: id, command: "withdraw" })),
    ).rejects.toThrow("drafts=withdrawn");
    mocks.rpc.mockResolvedValue({ error: "unavailable" });
    await expect(
      requestStudentDraftPermission(form({ link: id, command: "withdraw" })),
    ).rejects.toThrow("drafts=failed");
  });
  it("returns only a reserved path for the exact draft", async () => {
    await expect(reserveStudentClip("bad")).resolves.toBeNull();
    mocks.rpc
      .mockResolvedValueOnce({ data: path })
      .mockResolvedValueOnce({ data: owner + "/" + perm })
      .mockResolvedValueOnce({ error: "closed" });
    await expect(reserveStudentClip(id)).resolves.toBe(path);
    await expect(reserveStudentClip(id)).resolves.toBeNull();
    await expect(reserveStudentClip(id)).resolves.toBeNull();
  });
  it("does not delete text while physical clip removal cannot be confirmed", async () => {
    await expect(removeStudentDraft(form())).rejects.toThrow("result=failed");
    mocks.rpc.mockResolvedValueOnce({ data: [path] });
    mocks.remove.mockResolvedValueOnce({ error: "failed" });
    await expect(removeStudentDraft(form({ draft: id }))).rejects.toThrow(
      "result=failed",
    );
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "builder_feed_student_remove",
      expect.anything(),
    );
    mocks.rpc
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: true });
    await expect(removeStudentDraft(form({ draft: "all" }))).rejects.toThrow(
      "result=deleted",
    );
    expect(mocks.rpc).toHaveBeenLastCalledWith("builder_feed_student_remove", {
      p_draft: null,
    });
    mocks.rpc
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: false });
    await expect(removeStudentDraft(form({ draft: id }))).rejects.toThrow(
      "result=failed",
    );
  });
  it("checks object paths before privileged deletion and handles cleanup retry", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: [path, perm + "/" + id] });
    await expect(purgeOwnedStudentClip(null)).resolves.toBe(false);
    expect(mocks.remove).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValueOnce({ data: [owner + "/" + perm] });
    await expect(purgeOwnedStudentClip(id)).resolves.toBe(false);
    mocks.rpc.mockResolvedValueOnce({ error: "blocked" });
    await expect(purgeOwnedStudentClip(id)).resolves.toBe(false);
    mocks.rpc.mockResolvedValueOnce({ data: [path] });
    mocks.serviceRpc.mockResolvedValueOnce({ data: false });
    await expect(removeStudentClip(form({ draft: id }))).rejects.toThrow(
      "result=failed",
    );
    mocks.rpc.mockResolvedValueOnce({ data: [path] });
    await expect(removeStudentClip(form({ draft: id }))).rejects.toThrow(
      "result=clip_removed",
    );
    expect(mocks.serviceRpc).toHaveBeenLastCalledWith(
      "builder_feed_student_clip_finalize_remove",
      { p_draft: id, p_owner: owner },
    );
    await expect(removeStudentClip(form())).rejects.toThrow("result=failed");
  });
});

describe("peer sharing commands", () => {
  it("returns a validated pairing code, not a playback link", async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: id })
      .mockResolvedValueOnce({ data: "/video" })
      .mockResolvedValueOnce({ data: id, error: "closed" });
    const initial = { code: null, error: false };
    await expect(generateStudentPeerCode(initial)).resolves.toEqual({
      code: id,
      error: false,
    });
    await expect(generateStudentPeerCode(initial)).resolves.toEqual({
      code: null,
      error: true,
    });
    await expect(generateStudentPeerCode(initial)).resolves.toEqual({
      code: null,
      error: true,
    });
  });
  it("issues only valid peer invites, acceptance and revocation", async () => {
    await expect(
      shareStudentProject(form({ draft: id, code: "url" })),
    ).rejects.toThrow("result=peer_failed");
    await expect(
      shareStudentProject(form({ draft: id, code: " " + perm + " " })),
    ).rejects.toThrow("result=shared");
    expect(mocks.rpc).toHaveBeenCalledWith("builder_feed_student_peer_share", {
      p_draft: id,
      p_code: perm,
    });
    await expect(
      updateStudentPeerGrant(form({ grant: id, choice: "approve" })),
    ).rejects.toThrow("result=peer_failed");
    await expect(
      updateStudentPeerGrant(form({ grant: id, choice: "accept" })),
    ).rejects.toThrow("result=peer_accepted");
    await expect(
      updateStudentPeerGrant(form({ grant: id, choice: "revoke" })),
    ).rejects.toThrow("result=peer_revoked");
    mocks.rpc.mockResolvedValue({ data: false });
    await expect(
      shareStudentProject(form({ draft: id, code: perm })),
    ).rejects.toThrow("result=peer_failed");
    await expect(
      updateStudentPeerGrant(form({ grant: id, choice: "accept" })),
    ).rejects.toThrow("result=peer_failed");
  });
  it("does not accept free-text reports, arbitrary review choices or invalid guardian links", async () => {
    await expect(
      reportStudentProject(form({ draft: id, reason: "a name" })),
    ).rejects.toThrow("result=peer_failed");
    await expect(
      reviewStudentProject(form({ report: id, decision: "approve" })),
    ).rejects.toThrow("student=failed");
    await expect(
      withdrawStudentPeerPermission(form({ link: "not-a-link" })),
    ).rejects.toThrow("drafts=failed");
    expect(mocks.rpc).not.toHaveBeenCalled();
    await expect(
      reportStudentProject(form({ draft: id, reason: "private_info" })),
    ).rejects.toThrow("result=peer_reported");
    await expect(
      reviewStudentProject(form({ report: id, decision: "hide" })),
    ).rejects.toThrow("student=reviewed");
    await expect(
      withdrawStudentPeerPermission(form({ link: id })),
    ).rejects.toThrow("drafts=peer_withdrawn");
    mocks.rpc.mockResolvedValue({ error: "denied" });
    await expect(
      reportStudentProject(form({ draft: id, reason: "other" })),
    ).rejects.toThrow("result=peer_failed");
    await expect(
      reviewStudentProject(form({ report: id, decision: "dismiss" })),
    ).rejects.toThrow("student=failed");
    await expect(
      withdrawStudentPeerPermission(form({ link: id })),
    ).rejects.toThrow("drafts=failed");
  });
});
