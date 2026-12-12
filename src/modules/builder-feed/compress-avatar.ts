import { avatarBytes } from "./contract";

export const avatarTargetBytes = Math.min(128 * 1024, avatarBytes);
const unreadable =
  "This phone couldn’t read that photo. Try a JPG, PNG, or WebP image.";
const uncompressible =
  "This phone couldn’t prepare that photo. Try a different picture.";

function decodePhoto(photo: HTMLImageElement, url: string) {
  return new Promise<void>((resolve, reject) => {
    photo.onload = () => resolve();
    photo.onerror = () => reject(new Error(unreadable));
    photo.src = url;
  });
}
function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, quality),
  );
}
export async function compressBuilderAvatar(file: File): Promise<File> {
  if (!file.size) throw new Error(unreadable);
  const photo = new Image();
  const url = URL.createObjectURL(file);
  try {
    await decodePhoto(photo, url);
    const { naturalWidth: width, naturalHeight: height } = photo;
    if (!width || !height) throw new Error(unreadable);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(uncompressible);
    let type = "image/webp";
    for (const limit of [512, 384, 256]) {
      const scale = Math.min(1, limit / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.72, 0.57]) {
        let blob = await encode(canvas, type, quality);
        if (blob?.type !== type && type === "image/webp") {
          type = "image/jpeg";
          blob = await encode(canvas, type, quality);
        }
        if (
          blob?.type === type &&
          blob.size > 0 &&
          blob.size <= avatarTargetBytes
        )
          return new File(
            [blob],
            type === "image/webp" ? "profile.webp" : "profile.jpg",
            { type },
          );
      }
    }
    throw new Error(uncompressible);
  } finally {
    URL.revokeObjectURL(url);
  }
}
