import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(url);
  },
}));
vi.mock("./dal", () => ({ feedClient: async () => ({ rpc: mocks.rpc }) }));
import {
  canOperateStudentWork,
  getParticipantAccess,
  loadStudentOperatorQueue,
} from "./student-gallery-operator";
import {
  decideStudentWorkAccess,
  requestParticipantAccess,
} from "./student-gallery-operator-actions";
const id = "12345678-1234-4567-8910-000000000001";
function form(input: Record<string, string>) {
  const data = new FormData();
  Object.entries(input).forEach(([k, v]) => data.append(k, v));
  return data;
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.rpc.mockResolvedValue({ data: true });
});
describe("Student Work operator transport", () => {
  it("fails closed for an unavailable access account or an unauthorized queue", async () => {
    mocks.rpc.mockResolvedValue({ error: "not available", data: null });
    await expect(canOperateStudentWork()).resolves.toBe(false);
    await expect(getParticipantAccess()).resolves.toBeNull();
    await expect(loadStudentOperatorQueue("pending", 0)).resolves.toBeNull();
  });
  it("parses only the bounded handle/state shape and drops unexpected private values", async () => {
    const entry = {
      id,
      kind: "guardian",
      requester: "adult",
      student: "learner",
      state: "pending",
      expires: null,
      email: "never-return@example.test",
    };
    mocks.rpc
      .mockResolvedValueOnce({ data: true })
      .mockResolvedValueOnce({ data: { open: true, status: "expired" } })
      .mockResolvedValueOnce({ data: Array.from({ length: 21 }, () => entry) });
    await expect(canOperateStudentWork()).resolves.toBe(true);
    await expect(getParticipantAccess()).resolves.toEqual({
      open: true,
      status: "expired",
    });
    const queue = await loadStudentOperatorQueue("pending", 20);
    expect(queue?.entries.length).toBe(20);
    expect(queue?.more).toBe(true);
    expect(queue?.entries[0]).not.toHaveProperty("email");
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "builder_feed_student_gallery_operator_queue",
      { p_state: "pending", p_offset: 20 },
    );
  });
  it("requires participant request to be their own explicitly acknowledged opt-in", async () => {
    await expect(
      requestParticipantAccess(form({ choice: "request" })),
    ).rejects.toThrow("result=failed");
    await expect(
      requestParticipantAccess(form({ choice: "grant" })),
    ).rejects.toThrow("result=failed");
    expect(mocks.rpc).not.toHaveBeenCalled();
    await expect(
      requestParticipantAccess(
        form({ choice: "request", acknowledge: "on", account: id }),
      ),
    ).rejects.toThrow("result=requested");
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "builder_feed_student_gallery_participant_request",
      { p_action: "request", p_notice: "student-feed-adult-participant-v2" },
    );
    await expect(
      requestParticipantAccess(form({ choice: "withdraw" })),
    ).rejects.toThrow("result=withdrawn");
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "builder_feed_student_gallery_participant_request",
      { p_action: "withdraw", p_notice: null },
    );
    mocks.rpc.mockResolvedValue({ data: false });
    await expect(
      requestParticipantAccess(form({ choice: "withdraw" })),
    ).rejects.toThrow("result=failed");
  });
  it("rejects arbitrary requests, asks explicit verification, and allows decline/revoke without sending private documents", async () => {
    const approval = { kind: "guardian", request: id, choice: "approve" };
    await expect(decideStudentWorkAccess(form(approval))).rejects.toThrow(
      "result=failed",
    );
    await expect(
      decideStudentWorkAccess(
        form({ ...approval, verified: "on", days: "366" }),
      ),
    ).rejects.toThrow("result=failed");
    await expect(
      decideStudentWorkAccess(
        form({ ...approval, request: "unknown", verified: "on", days: "90" }),
      ),
    ).rejects.toThrow("result=failed");
    expect(mocks.rpc).not.toHaveBeenCalled();
    await expect(
      decideStudentWorkAccess(
        form({
          ...approval,
          verified: "on",
          days: "90",
          identityDocument: "not transmitted",
        }),
      ),
    ).rejects.toThrow("result=recorded");
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "builder_feed_student_gallery_operator_decide",
      {
        p_kind: "guardian",
        p_request: id,
        p_choice: "approve",
        p_days: 90,
        p_verified: true,
      },
    );
    await expect(
      decideStudentWorkAccess(
        form({ kind: "participant", request: id, choice: "decline" }),
      ),
    ).rejects.toThrow("result=recorded");
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "builder_feed_student_gallery_operator_decide",
      {
        p_kind: "participant",
        p_request: id,
        p_choice: "decline",
        p_days: null,
        p_verified: false,
      },
    );
    mocks.rpc.mockResolvedValue({ error: "denied" });
    await expect(
      decideStudentWorkAccess(
        form({ kind: "participant", request: id, choice: "revoke" }),
      ),
    ).rejects.toThrow("result=failed");
  });
});
