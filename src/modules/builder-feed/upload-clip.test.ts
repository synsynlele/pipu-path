import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadBuilderClip } from "./upload-clip";

vi.mock("@/lib/config/env", () => ({
  requireSupabasePublicEnvironment: () => ({
    url: "https://storage.example.test/",
    anonKey: "test-publishable-key",
  }),
}));

const xhr = {
  open: vi.fn(),
  send: vi.fn(),
  setRequestHeader: vi.fn(),
  upload: {
    onprogress: (_event: {
      lengthComputable: boolean;
      loaded: number;
      total: number;
    }) => {
      void _event;
    },
  },
  onload: () => {},
  onerror: () => {},
  onabort: () => {},
  ontimeout: () => {},
  status: 200,
};

describe("direct builder clip upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "XMLHttpRequest",
      class {
        constructor() {
          return xhr;
        }
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  function start(callback = vi.fn()) {
    const file = new File(["demo"], "demo.webm", { type: "video/webm" });
    return uploadBuilderClip(file, "builder/safe clip", "test-token", callback);
  }

  it("sends the clip directly, reports bytes sent, and waits for storage success", async () => {
    const progress = vi.fn();
    const result = start(progress);
    expect(xhr.open).toHaveBeenCalledWith(
      "POST",
      "https://storage.example.test/storage/v1/object/builder-clips/builder/safe%20clip",
    );
    expect(xhr.setRequestHeader).toHaveBeenCalledWith(
      "Authorization",
      "Bearer test-token",
    );
    expect(xhr.setRequestHeader).toHaveBeenCalledWith("x-upsert", "false");
    expect(xhr.send.mock.calls[0][0].get("").name).toBe("demo.webm");
    xhr.upload.onprogress({ lengthComputable: false, loaded: 10, total: 0 });
    xhr.upload.onprogress({ lengthComputable: true, loaded: 1, total: 3 });
    xhr.upload.onprogress({ lengthComputable: true, loaded: 3, total: 3 });
    expect(progress.mock.calls).toEqual([[33], [100]]);
    xhr.status = 200;
    xhr.onload();
    await expect(result).resolves.toBeUndefined();
  });

  it("fails on storage rejection, interrupted network and timeout", async () => {
    const rejected = start();
    xhr.status = 403;
    xhr.onload();
    await expect(rejected).rejects.toThrow("Couldn’t upload");
    for (const error of ["onerror", "onabort", "ontimeout"] as const) {
      const interrupted = start();
      xhr[error]();
      await expect(interrupted).rejects.toThrow("did not finish");
    }
  });
});
