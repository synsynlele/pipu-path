// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Composer } from "./composer";

const mocks = vi.hoisted(() => ({
  begin: vi.fn(),
  share: vi.fn(),
  compress: vi.fn(),
  upload: vi.fn(),
  from: vi.fn(),
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/modules/builder-feed/actions", () => ({}));
vi.mock("@/modules/builder-feed/student-draft-actions", () => ({
  beginStudentClipPost: mocks.begin,
  shareUploadedStudentClip: mocks.share,
}));
vi.mock("@/modules/builder-feed/compress-clip", () => ({
  clipNeedsCompression: () => false,
  checkFeedClipLength: vi.fn(),
  maxClipSeconds: 120,
  compressBuilderClip: mocks.compress,
}));
vi.mock("@/lib/supabase/browser", () => ({
  createBrowserSupabaseClient: () => ({ storage: { from: mocks.from } }),
}));
beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
  mocks.from.mockReturnValue({ upload: mocks.upload });
  mocks.begin.mockImplementation(async (id) => "owner/" + id);
  mocks.compress.mockImplementation(async (file) => file);
  mocks.upload.mockResolvedValue({ error: null });
});
afterEach(cleanup);

async function preview() {
  fireEvent.click(screen.getByRole("button", { name: "Post a build" }));
  expect(await screen.findByRole("heading", { name: "Camera" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Gallery" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Phone camera" })).toBeVisible();
  fireEvent.change(screen.getByLabelText("Gallery video"), {
    target: {
      files: [new File(["synthetic"], "sample.webm", { type: "video/webm" })],
    },
  });
  await screen.findByRole("heading", { name: "Review clip" });
}

test("same camera and review surface uses private silent preparation, no written draft or public choice", async () => {
  render(<Composer studentProject={{ canShare: true }} publicAudience />);
  await preview();
  expect(mocks.compress).toHaveBeenCalledWith(
    expect.any(File),
    expect.any(AbortSignal),
    expect.any(Function),
    { privateProject: true },
  );
  expect(screen.queryByText("Make public")).toBeNull();
  expect(
    screen.getByRole("checkbox", {
      name: /what I built, tested, or improved/i,
    }),
  ).toBeVisible();
  expect(screen.queryByLabelText("Add a caption (optional)")).toBeNull();
  expect(mocks.begin).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save privately" }));
  await waitFor(() =>
    expect(mocks.push).toHaveBeenCalledWith(
      "/builder-feed/profile?result=clip_saved",
    ),
  );
  expect(mocks.from).toHaveBeenCalledWith("student-project-clips");
  expect(mocks.share).not.toHaveBeenCalled();
});

test("share calls only the private backend after acknowledgement", async () => {
  mocks.share.mockResolvedValue(true);
  render(<Composer studentProject={{ canShare: true }} />);
  await preview();
  const post = screen.getByRole("button", { name: "Share to Builder Feed" });
  fireEvent.click(post);
  expect(mocks.begin).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(post);
  await waitFor(() =>
    expect(mocks.share).toHaveBeenCalledWith(expect.any(String), true),
  );
  expect(mocks.push).toHaveBeenCalledWith(
    expect.stringMatching(/^\/builder-feed\?student=/),
  );
});

test("an adult still uses the same camera and review with the original approved audience controls", async () => {
  render(<Composer publicAudience />);
  await preview();
  expect(screen.getByText("Make public")).toBeVisible();
  expect(screen.getByRole("button", { name: "Post to feed" })).toBeVisible();
  expect(mocks.compress).not.toHaveBeenCalled();
});

test("opening once with the persistent plus shows the previously unmounted dialog", async () => {
  render(<Composer />);
  const button = screen.getByRole("button", { name: "Post a build" });
  expect(document.querySelector("dialog")).toBeNull();
  fireEvent.click(button);
  expect(await screen.findByRole("heading", { name: "Camera" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Post a build" })).toBe(button);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(button);
  expect(screen.getByRole("dialog")).toBeVisible();
});

test("the shared Post dialog offers sharing setup before requesting camera access", async () => {
  render(<Composer permissionRequired canStartSharing />);
  fireEvent.click(screen.getByRole("button", { name: "Post a build" }));
  expect(await screen.findByRole("dialog", { name: "" })).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Set up project sharing" }),
  ).toHaveAttribute("href", "/builder-feed/student-access");
  expect(screen.queryByRole("button", { name: "Phone camera" })).toBeNull();
  expect(mocks.begin).not.toHaveBeenCalled();
});
