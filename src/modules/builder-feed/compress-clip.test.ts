import { afterEach, expect, test, vi } from "vitest";
import {
  clipNeedsCompression,
  compressBuilderClip,
  encodingBudget,
} from "./compress-clip";
import { byteLimit } from "./contract";
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
test("only oversized or unsupported encodings need conversion", () => {
  for (const type of ["video/webm", "video/mp4"]) {
    expect(clipNeedsCompression({ size: byteLimit, type })).toBe(false);
    expect(clipNeedsCompression({ size: byteLimit + 1, type })).toBe(true);
  }
  expect(clipNeedsCompression({ size: 1, type: "video/quicktime" })).toBe(true);
});

function fakePhone({
  size = 3000,
  duration = 4,
  decoderError = false,
  zeroWidth = false,
  failPlayback = false,
  empty = false,
} = {}) {
  const stopTrack = vi.fn(),
    closeSound = vi.fn(async () => undefined),
    draw = vi.fn();
  const media = {
    set src(_src: string) {
      queueMicrotask(() =>
        decoderError ? media.onerror?.() : media.onloadeddata?.(),
      );
    },
    onloadeddata: null as (() => void) | null,
    onerror: null as (() => void) | null,
    onended: null as (() => void) | null,
    duration,
    videoWidth: zeroWidth ? 0 : 1920,
    videoHeight: 1080,
    paused: false,
    ended: false,
    play: async () => {
      if (failPlayback) throw Error();
      setTimeout(() => media.onended?.(), 0);
    },
    pause: vi.fn(),
    removeAttribute: vi.fn(),
  };
  const stream = { addTrack: vi.fn(), getTracks: () => [{ stop: stopTrack }] };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: draw }),
    captureStream: () => stream,
  };
  vi.spyOn(document, "createElement").mockImplementation((name) => {
    if (name === "video") return media as unknown as HTMLElement;
    if (name === "canvas") return canvas as unknown as HTMLElement;
    throw new Error("Unexpected element");
  });
  const baseURL = URL;
  class LocalURL extends baseURL {
    static createObjectURL = vi.fn(() => "blob:input");
    static revokeObjectURL = vi.fn();
  }
  vi.stubGlobal("URL", LocalURL);
  vi.stubGlobal(
    "AudioContext",
    class {
      createMediaElementSource() {
        return { connect: vi.fn() };
      }
      createMediaStreamDestination() {
        return { stream: { getAudioTracks: () => [{ stop: stopTrack }] } };
      }
      async resume() {}
      close = closeSound;
    },
  );
  vi.stubGlobal(
    "MediaRecorder",
    class {
      static isTypeSupported() {
        return true;
      }
      state = "inactive";
      ondataavailable: ((ev: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        if (!empty)
          this.ondataavailable?.({ data: new Blob([new Uint8Array(size)]) });
        this.onstop?.();
      }
    },
  );
  return { canvas, draw, closeSound, stopTrack, url: LocalURL };
}
function sample() {
  return new File(["abc"], "clip.webm", { type: "video/webm" });
}
test("returns a bounded video copy and always disposes its local resources", async () => {
  const phone = fakePhone();
  const f = await compressBuilderClip(sample(), new AbortController().signal);
  expect(f).toMatchObject({
    name: "pipupath-clip.webm",
    type: "video/webm",
    size: 3000,
  });
  expect(phone.canvas.width).toBe(720);
  expect(phone.draw).toHaveBeenCalled();
  expect(phone.closeSound).toHaveBeenCalled();
  expect(phone.stopTrack).toHaveBeenCalled();
  expect(phone.url.revokeObjectURL).toHaveBeenCalledWith("blob:input");
});
test("never silently trims a long clip or uploads an oversized result", async () => {
  fakePhone({ duration: 121 });
  await expect(
    compressBuilderClip(sample(), new AbortController().signal),
  ).rejects.toThrow("Trim this video");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fakePhone({ size: byteLimit + 1 });
  await expect(
    compressBuilderClip(sample(), new AbortController().signal),
  ).rejects.toThrow("still too large");
});
test("fails safely for unreadable media, unavailable compression, and cancellation", async () => {
  fakePhone({ decoderError: true });
  await expect(
    compressBuilderClip(sample(), new AbortController().signal),
  ).rejects.toThrow("can’t read");
  const controller = new AbortController();
  controller.abort();
  await expect(
    compressBuilderClip(sample(), controller.signal),
  ).rejects.toMatchObject({ name: "AbortError" });
  vi.stubGlobal("MediaRecorder", undefined);
  await expect(
    compressBuilderClip(sample(), new AbortController().signal),
  ).rejects.toThrow("can’t compress");
  await expect(
    compressBuilderClip(
      new File([], "empty.webm"),
      new AbortController().signal,
    ),
  ).rejects.toThrow("short video");
});
test("empty output and failed playback are not accepted", async () => {
  fakePhone({ empty: true });
  await expect(
    compressBuilderClip(sample(), new AbortController().signal),
  ).rejects.toThrow("empty clip");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fakePhone({ failPlayback: true });
  await expect(
    compressBuilderClip(sample(), new AbortController().signal),
  ).rejects.toThrow("couldn’t play");
});

test("the bitrate budget fits both 90 seconds and the two-minute maximum", () => {
  const audio = 48000;
  for (const duration of [90, 120]) {
    expect(((encodingBudget(duration) + audio) * duration) / 8).toBeLessThan(
      byteLimit,
    );
  }
  expect(encodingBudget(90)).toBeGreaterThan(encodingBudget(120));
});
