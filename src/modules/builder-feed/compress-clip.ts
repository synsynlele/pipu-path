import { byteLimit, clipTypes } from "./contract";

export const recommendedClipSeconds = 90;
export const maxClipSeconds = 120;
const audioBitsPerSecond = 48000;
const clipBudgetBytes = 5 * 1024 * 1024;

export function encodingBudget(seconds: number) {
  return Math.min(
    1300000,
    Math.floor((clipBudgetBytes * 8) / Math.max(1, seconds)) -
      audioBitsPerSecond,
  );
}

function checkDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0)
    throw new Error(
      "This phone couldn’t check the clip length. Try a short MP4 or WebM.",
    );
  if (seconds > maxClipSeconds)
    throw new Error(
      "Trim this video to 2 minutes or less, then choose it again.",
    );
}

export async function checkFeedClipLength(file: File, signal: AbortSignal) {
  const media = document.createElement("video");
  media.preload = "metadata";
  const local = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(fail, 8000);
      function clean() {
        clearTimeout(deadline);
        signal.removeEventListener("abort", abort);
        media.onloadedmetadata = null;
        media.ondurationchange = null;
        media.onerror = null;
      }
      function abort() {
        clean();
        reject(new DOMException("Cancelled", "AbortError"));
      }
      function fail() {
        clean();
        reject(
          new Error(
            "This phone couldn’t check the clip length. Try a short MP4 or WebM.",
          ),
        );
      }
      function check() {
        if (!Number.isFinite(media.duration)) return;
        clean();
        try {
          checkDuration(media.duration);
          resolve();
        } catch (error) {
          reject(error);
        }
      }
      media.onerror = fail;
      media.ondurationchange = check;
      media.onloadedmetadata = () => {
        if (!Number.isFinite(media.duration)) {
          // Some WebM encoders omit duration; seeking lets the browser find its endpoint.
          try {
            media.currentTime = 1e10;
          } catch {
            fail();
          }
        } else check();
      };
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      else media.src = local;
    });
  } finally {
    media.removeAttribute("src");
    URL.revokeObjectURL(local);
  }
}
const silentFormats = [
  "video/webm;codecs=vp8",
  "video/mp4;codecs=avc1",
  "video/webm",
  "video/mp4",
];
const formats = [
  "video/webm;codecs=vp8,opus",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/webm",
  "video/mp4",
];

export function clipNeedsCompression(file: Pick<File, "size" | "type">) {
  return file.size > byteLimit || !clipTypes.some((type) => type === file.type);
}

/** No network requests: decode, resize, and encode a local copy. */
export async function compressBuilderClip(
  file: File,
  signal: AbortSignal,
  progress?: (percent: number) => void,
  options: { privateProject?: boolean } = {},
) {
  const privateClip = options.privateProject === true;
  const limit = privateClip ? 2 * 1024 * 1024 : byteLimit;
  if (!file.size) throw new Error("Choose a short video from Gallery.");
  const mime =
    typeof MediaRecorder !== "undefined"
      ? (privateClip ? silentFormats : formats).find((type) =>
          MediaRecorder.isTypeSupported(type),
        )
      : undefined;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (
    !mime ||
    !ctx ||
    !canvas.captureStream ||
    (!privateClip && typeof AudioContext === "undefined")
  )
    throw new Error(
      privateClip
        ? "This phone can’t prepare a private project clip here."
        : "This phone can’t compress that clip here. Choose an MP4 or WebM under 6 MB.",
    );

  const media = document.createElement("video");
  media.playsInline = true;
  media.preload = "auto";
  const local = URL.createObjectURL(file);
  let sound: AudioContext | undefined;
  let mediaStream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let animation = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    let audio: MediaStreamTrack[] = [];
    if (!privateClip) {
      sound = new AudioContext();
      const source = sound.createMediaElementSource(media);
      const soundOutput = sound.createMediaStreamDestination();
      source.connect(soundOutput);
      audio = soundOutput.stream.getAudioTracks();
      void sound.resume().catch(() => undefined);
    } else media.muted = true;

    const read = new Promise<void>((resolve, reject) => {
      function clean() {
        if (timeout) clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
        media.onloadeddata = null;
        media.onerror = null;
      }
      function abort() {
        clean();
        reject(new DOMException("Cancelled", "AbortError"));
      }
      function fail() {
        clean();
        reject(
          new Error(
            "This phone can’t read that video. Try a short MP4 or WebM.",
          ),
        );
      }
      media.onloadeddata = () => {
        clean();
        resolve();
      };
      media.onerror = fail;
      signal.addEventListener("abort", abort, { once: true });
      timeout = setTimeout(fail, 10000);
      if (signal.aborted) abort();
      else media.src = local;
    });
    await read;
    checkDuration(media.duration);
    if (privateClip && media.duration > 60)
      throw new Error("Choose a project clip no longer than one minute.");
    if (!media.videoWidth || !media.videoHeight)
      throw new Error("Choose a file with a visible video track.");
    const scale = Math.min(
      1,
      (privateClip
        ? 480
        : media.duration > recommendedClipSeconds
          ? 640
          : 720) / Math.max(media.videoWidth, media.videoHeight),
    );
    canvas.width = Math.max(2, Math.floor((media.videoWidth * scale) / 2) * 2);
    canvas.height = Math.max(
      2,
      Math.floor((media.videoHeight * scale) / 2) * 2,
    );
    const draw = () => ctx.drawImage(media, 0, 0, canvas.width, canvas.height);
    draw();
    mediaStream = canvas.captureStream(24);
    for (const track of audio) mediaStream.addTrack(track);
    recorder = new MediaRecorder(mediaStream, {
      mimeType: mime,
      videoBitsPerSecond: privateClip
        ? Math.min(800000, Math.floor((limit * 7) / media.duration))
        : encodingBudget(media.duration),
      ...(privateClip ? {} : { audioBitsPerSecond }),
    });
    const active = recorder;
    const result = await new Promise<File>((resolve, reject) => {
      const chunks: Blob[] = [];
      let bytes = 0;
      function clean() {
        if (timeout) clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
        media.ontimeupdate = null;
        media.onended = null;
        media.onerror = null;
        active.ondataavailable = null;
        active.onstop = null;
        active.onerror = null;
      }
      function fail(error: Error) {
        clean();
        reject(error);
      }
      function abort() {
        fail(new DOMException("Cancelled", "AbortError"));
      }
      function stop() {
        if (active.state !== "inactive") active.stop();
      }
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) {
        abort();
        return;
      }
      media.onended = stop;
      let lastPercent = -1;
      media.ontimeupdate = () => {
        const percent = Math.min(
          99,
          Math.floor((100 * media.currentTime) / media.duration),
        );
        if (progress && percent > lastPercent) {
          lastPercent = percent;
          progress(percent);
        }
      };
      media.onerror = () =>
        fail(new Error("This clip could not be read all the way through."));
      active.onerror = () =>
        fail(new Error("This phone couldn’t finish compressing the clip."));
      active.ondataavailable = (e) => {
        bytes += e.data.size;
        if (bytes > limit) {
          fail(
            new Error("This clip is still too large. Choose a shorter clip."),
          );
          stop();
        } else if (e.data.size) chunks.push(e.data);
      };
      active.onstop = () => {
        clean();
        if (!bytes) {
          reject(
            new Error("Compression made an empty clip. Try a different video."),
          );
          return;
        }
        const type = mime.startsWith("video/mp4") ? "video/mp4" : "video/webm";
        resolve(
          new File(chunks, "pipupath-clip." + type.split("/")[1], { type }),
        );
      };
      timeout = setTimeout(
        () => fail(new Error("Compression timed out. Try a shorter clip.")),
        (Math.min(maxClipSeconds, media.duration) + 15) * 1000,
      );
      try {
        active.start(300);
      } catch {
        fail(new Error("This phone couldn’t start video compression."));
        return;
      }
      void media
        .play()
        .then(() => {
          const tick = () => {
            if (!media.paused && !media.ended) {
              draw();
              animation = requestAnimationFrame(tick);
            }
          };
          animation = requestAnimationFrame(tick);
        })
        .catch(() =>
          fail(new Error("This phone couldn’t play the clip to compress it.")),
        );
    });
    return result;
  } finally {
    if (timeout) clearTimeout(timeout);
    cancelAnimationFrame(animation);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    mediaStream?.getTracks().forEach((track) => track.stop());
    media.pause();
    media.removeAttribute("src");
    URL.revokeObjectURL(local);
    if (sound) void sound.close().catch(() => undefined);
  }
}
