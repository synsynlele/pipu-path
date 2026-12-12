import { requireSupabasePublicEnvironment } from "@/lib/config/env";
import { clipBucket } from "./contract";

/** Upload directly into the private bucket under the existing storage policies. */
export function uploadBuilderClip(
  clip: File,
  path: string,
  accessToken: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  const { url, anonKey } = requireSupabasePublicEnvironment();
  const key = path.split("/").map(encodeURIComponent).join("/");
  const endpoint = `${url.replace(/\/$/, "")}/storage/v1/object/${clipBucket}/${key}`;
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0)
        onProgress(
          Math.min(100, Math.floor((event.loaded / event.total) * 100)),
        );
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error("Couldn’t upload this clip."));
    };
    request.onerror =
      request.ontimeout =
      request.onabort =
        () => reject(new Error("The upload did not finish."));
    request.open("POST", endpoint);
    request.timeout = 180_000;
    request.setRequestHeader("apikey", anonKey);
    request.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    request.setRequestHeader("x-upsert", "false");
    const body = new FormData();
    body.append("cacheControl", "3600");
    body.append("", clip);
    request.send(body);
  });
}
