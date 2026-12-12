import { beforeEach, expect, test, vi } from "vitest";
import { loadWiderPreview, loadWiderPreviewReports } from "./wider-preview";
import {
  hideReportedPreview,
  sendPreviewFeedback,
} from "./wider-preview-actions";
import {
  previewDemoId,
  previewDemoObject,
  previewDemoUrl,
} from "./preview-demo";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  signed: vi.fn(),
  enabled: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./dal", () => ({
  feedClient: async () => ({
    rpc: mock.rpc,
    client: { storage: { from: mock.from } },
  }),
}));
vi.mock("./contract", () => ({ feedEnabled: mock.enabled }));
vi.mock("next/cache", () => ({ revalidatePath: mock.revalidate }));

const ok = (data: unknown) => ({ data, error: null });
const sandboxId = "11111111-1111-4111-8111-111111111111";
const missingId = "22222222-2222-4222-8222-222222222222";
const example = {
  id: previewDemoId,
  title: "Pencil dock",
  object_path: previewDemoObject,
};
beforeEach(() => {
  vi.resetAllMocks();
  mock.enabled.mockReturnValue(true);
  mock.from.mockReturnValue({ createSignedUrls: mock.signed });
});
test("closed, invalid and empty previews never request media", async () => {
  mock.rpc
    .mockResolvedValueOnce(ok(null))
    .mockResolvedValueOnce(ok({ bad: true }))
    .mockResolvedValueOnce(ok([]));
  expect(await loadWiderPreview()).toBeNull();
  expect(await loadWiderPreview()).toBeNull();
  expect(await loadWiderPreview()).toEqual([]);
  expect(mock.from).not.toHaveBeenCalled();
});
test("the bundled clip keeps its protected path; only reviewed storage results can be played", async () => {
  mock.rpc.mockResolvedValueOnce(ok([example]));
  expect(await loadWiderPreview()).toEqual([
    { id: previewDemoId, title: example.title, src: previewDemoUrl },
  ]);
  expect(mock.signed).not.toHaveBeenCalled();
  mock.rpc.mockResolvedValueOnce(
    ok([
      example,
      { id: sandboxId, title: "Reviewed", object_path: "approved.webm" },
      { id: missingId, title: "Missing", object_path: "missing.webm" },
    ]),
  );
  mock.signed.mockResolvedValueOnce(
    ok([{ path: "approved.webm", signedUrl: "private-url" }]),
  );
  expect(await loadWiderPreview()).toEqual([
    { id: previewDemoId, title: example.title, src: previewDemoUrl },
    { id: sandboxId, title: "Reviewed", src: "private-url" },
  ]);
  expect(mock.from).toHaveBeenCalledWith("builder-preview");
  expect(mock.signed).toHaveBeenCalledWith(
    ["approved.webm", "missing.webm"],
    180,
  );
});
test("the private reports loader accepts aggregate feedback but not an unauthorised response", async () => {
  const totals = [
    { id: sandboxId, title: "Reviewed", reports: 0, inspired: 2, unclear: 1 },
  ];
  mock.rpc
    .mockResolvedValueOnce(ok(totals))
    .mockResolvedValueOnce(ok(null))
    .mockResolvedValueOnce({ data: totals, error: "denied" });
  expect(await loadWiderPreviewReports()).toEqual(totals);
  expect(await loadWiderPreviewReports()).toBeNull();
  expect(await loadWiderPreviewReports()).toBeNull();
});
test("feedback never accepts free-text or bypasses the disabled Feed", async () => {
  mock.enabled.mockReturnValueOnce(false);
  expect(await sendPreviewFeedback(sandboxId, "inspired")).toBe(false);
  expect(await sendPreviewFeedback("broken", "inspired")).toBe(false);
  expect(await sendPreviewFeedback(sandboxId, "private data")).toBe(false);
  expect(mock.rpc).not.toHaveBeenCalled();
  mock.rpc.mockResolvedValueOnce(ok(true)).mockResolvedValueOnce(ok(false));
  expect(await sendPreviewFeedback(sandboxId, "inspired")).toBe(true);
  expect(mock.rpc).toHaveBeenCalledWith("builder_feed_preview_feedback", {
    p_clip: sandboxId,
    p_choice: "inspired",
  });
  expect(await sendPreviewFeedback(sandboxId, "report")).toBe(false);
});
test("a denied removal never refreshes either page; a confirmed hide refreshes both", async () => {
  mock.rpc.mockResolvedValueOnce(ok(false)).mockResolvedValueOnce(ok(true));
  expect(await hideReportedPreview("broken")).toBe(false);
  expect(await hideReportedPreview(sandboxId)).toBe(false);
  expect(mock.revalidate).not.toHaveBeenCalled();
  expect(await hideReportedPreview(sandboxId)).toBe(true);
  expect(mock.revalidate.mock.calls).toEqual([
    ["/builder-feed"],
    ["/builder-feed/moderation"],
  ]);
});
