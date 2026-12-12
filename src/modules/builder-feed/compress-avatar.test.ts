import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { avatarTargetBytes, compressBuilderAvatar } from "./compress-avatar";

const ctx = { drawImage: vi.fn(), imageSmoothingQuality: "" };
const revoke = vi.fn();
let failDecode = false;

beforeEach(() => {
  failDecode = false;
  vi.clearAllMocks();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL() {
        return "blob:synthetic-photo";
      }
      static revokeObjectURL = revoke;
    },
  );
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 4000;
      naturalHeight = 3000;
      onload?: () => void;
      onerror?: () => void;
      set src(value: string) {
        if (!value || failDecode) this.onerror?.();
        else this.onload?.();
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const photo = () =>
  new File([new Uint8Array(avatarTargetBytes * 2)], "phone.png", {
    type: "image/png",
  });

describe("builder avatar compression", () => {
  it("keeps aspect ratio and lowers quality until the bytes fit", async () => {
    const encode = vi
      .spyOn(HTMLCanvasElement.prototype, "toBlob")
      .mockImplementation((cb, type, quality) => {
        cb(
          new Blob(
            [new Uint8Array(quality === 0.85 ? avatarTargetBytes + 1 : 2048)],
            { type },
          ),
        );
      });
    const result = await compressBuilderAvatar(photo());
    expect(result).toMatchObject({ type: "image/webp", size: 2048 });
    expect(ctx.drawImage).toHaveBeenCalledWith(
      expect.anything(),
      0,
      0,
      512,
      384,
    );
    expect(encode.mock.calls.map(([, , quality]) => quality)).toEqual([
      0.85, 0.72,
    ]);
    expect(revoke).toHaveBeenCalledWith("blob:synthetic-photo");
  });

  it("uses JPEG on a browser that does not encode WebP", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      (cb, type) => {
        cb(
          new Blob(["encoded"], {
            type: type === "image/webp" ? "image/png" : type,
          }),
        );
      },
    );
    const result = await compressBuilderAvatar(photo());
    expect(result).toMatchObject({ type: "image/jpeg", name: "profile.jpg" });
  });

  it("falls back to a smaller image rather than sending more bytes", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      function (this: HTMLCanvasElement, cb, type) {
        cb(
          new Blob(
            [new Uint8Array(this.width > 384 ? avatarTargetBytes + 1 : 2048)],
            { type },
          ),
        );
      },
    );
    const result = await compressBuilderAvatar(photo());
    expect(result.size).toBe(2048);
    expect(ctx.drawImage).toHaveBeenLastCalledWith(
      expect.anything(),
      0,
      0,
      384,
      288,
    );
  });

  it("rejects an unreadable image and releases the object URL", async () => {
    failDecode = true;
    await expect(compressBuilderAvatar(photo())).rejects.toThrow(
      "couldn’t read",
    );
    expect(revoke).toHaveBeenCalledWith("blob:synthetic-photo");
  });

  it("never returns an oversized encoding", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      (cb, type) => {
        cb(new Blob([new Uint8Array(avatarTargetBytes + 1)], { type }));
      },
    );
    await expect(compressBuilderAvatar(photo())).rejects.toThrow(
      "couldn’t prepare",
    );
  });
});
