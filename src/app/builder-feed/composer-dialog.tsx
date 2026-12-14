"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type Ref,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { publishClip, reserveClip } from "@/modules/builder-feed/actions";
import { clipBucket } from "@/modules/builder-feed/contract";
import {
  clipNeedsCompression,
  checkFeedClipLength,
  maxClipSeconds,
  compressBuilderClip,
} from "@/modules/builder-feed/compress-clip";
import {
  beginStudentClipPost,
  reserveStudentClip,
  shareUploadedStudentClip,
} from "@/modules/builder-feed/student-draft-actions";
import { uploadBuilderClip } from "@/modules/builder-feed/upload-clip";
import { Icon } from "./feed-icon";
import type { ComposerProps } from "./composer";
import styles from "./screen.module.css";

export function ComposerDialog({
  onPreviewPost,
  publicAudience = false,
  studentProject,
  permissionRequired,
  canStartSharing,
  sharingSetupHref = "/onboarding/guardian?feed=1",
  launcherRef,
}: ComposerProps & { launcherRef: Ref<() => void> }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const camera = useRef<HTMLVideoElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const nativeCamera = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const cutoff = useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = useRef(0);
  const previewRef = useRef("");
  const youthDraft = useRef<string | null>(null);
  const compression = useRef<AbortController | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  function stopCamera() {
    request.current++;
    if (cutoff.current) clearTimeout(cutoff.current);
    const active = recorder.current;
    if (active && active.state !== "inactive") {
      active.onstop = null;
      active.stop();
    }
    recorder.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setReady(false);
    setRecording(false);
  }
  useEffect(
    () => () => {
      request.current++;
      compression.current?.abort();
      if (cutoff.current) clearTimeout(cutoff.current);
      stream.current?.getTracks().forEach((track) => track.stop());
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );
  async function openCamera() {
    stopCamera();
    const token = request.current;
    setMessage("Opening camera…");
    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      )
        throw Error();
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 720 },
          height: { ideal: 1280 },
        },
        audio: false,
      });
      if (token !== request.current || !dialog.current?.open) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      if (camera.current) {
        camera.current.srcObject = media;
        void camera.current.play().catch(() => {});
      }
      setReady(true);
      setMessage("");
    } catch {
      if (token === request.current)
        setMessage(
          "Camera isn’t available here. You can use the phone camera or Gallery.",
        );
    }
  }
  async function accept(file: File | null, boundedRecording = false) {
    if (!file || !file.size) return;
    compression.current?.abort();
    const controller = new AbortController();
    compression.current = controller;
    stopCamera();
    let readyFile = file;
    const resizing = Boolean(studentProject) || clipNeedsCompression(file);
    if (resizing || !boundedRecording) {
      setCompressing(true);
      setMessage(
        resizing
          ? "Compressing on this phone. Keep this screen open."
          : "Checking clip length…",
      );
      try {
        if (resizing) {
          readyFile = await compressBuilderClip(
            file,
            controller.signal,
            (percent) => {
              if (!controller.signal.aborted)
                setMessage(
                  `Compressing on this phone: ${percent}%. Keep this screen open.`,
                );
            },
            studentProject ? { privateProject: true } : undefined,
          );
        } else {
          await checkFeedClipLength(file, controller.signal);
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setMessage(
            error instanceof Error
              ? error.message
              : "Couldn’t prepare this clip.",
          );
        return;
      } finally {
        if (!controller.signal.aborted) setCompressing(false);
      }
    } else {
      setCompressing(false);
    }
    if (controller.signal.aborted || !dialog.current?.open) return;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = URL.createObjectURL(readyFile);
    setPreview(previewRef.current);
    setClip(readyFile);
    setMessage(
      resizing ? "Compressed and ready. Review it before posting." : "",
    );
  }
  function record() {
    if (!stream.current) return;
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      return;
    }
    const mime = (["video/webm", "video/mp4"] as const).find((type) =>
      MediaRecorder.isTypeSupported(type),
    );
    if (!mime) {
      setMessage(
        "Use the phone camera or Gallery to choose an MP4 or WebM clip.",
      );
      return;
    }
    try {
      const mr = new MediaRecorder(stream.current, {
        mimeType: mime,
        videoBitsPerSecond: 340_000,
      });
      const chunks: Blob[] = [];
      recorder.current = mr;
      mr.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      mr.onstop = () => {
        setRecording(false);
        if (!chunks.some((chunk) => chunk.size > 0)) {
          setMessage(
            "The clip was too short. Record for a second or choose Gallery.",
          );
          return;
        }
        accept(
          new File(
            chunks,
            mime === "video/mp4" ? "pipu-build.mp4" : "pipu-build.webm",
            { type: mime },
          ),
          true,
        );
      };
      mr.onerror = () => {
        stopCamera();
        setMessage("Recording stopped. Try Gallery instead.");
      };
      mr.start(300);
      setRecording(true);
      cutoff.current = setTimeout(
        () => {
          if (mr.state === "recording") mr.stop();
        },
        (studentProject ? 60 : maxClipSeconds) * 1000 - 250,
      );
    } catch {
      setMessage("Can’t record here. Try the phone camera or Gallery.");
    }
  }
  function resetClip() {
    youthDraft.current = null;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = "";
    setPreview("");
    setClip(null);
  }
  async function upload(data: FormData, submitter: HTMLElement | null) {
    if (!clip) return;
    const raw = data.get("caption");
    const caption = typeof raw === "string" ? raw.trim() : "";
    if (onPreviewPost) {
      onPreviewPost(clip, caption);
      dialog.current?.close();
      return;
    }
    if (studentProject) {
      const share =
        studentProject.canShare && submitter?.dataset.projectShare === "true";
      if (share && data.get("projectAcknowledged") !== "on") {
        setMessage(
          "Confirm the clip contains only your project before sharing.",
        );
        return;
      }
      setBusy(true);
      setMessage("Uploading your private clip…");
      try {
        const id =
          studentProject.draft ?? youthDraft.current ?? crypto.randomUUID();
        youthDraft.current = id;
        const path = studentProject.draft
          ? await reserveStudentClip(id)
          : await beginStudentClipPost(id);
        if (!path) throw Error();
        const result = await createBrowserSupabaseClient()
          .storage.from("student-project-clips")
          .upload(path, clip, { contentType: clip.type, upsert: false });
        if (result.error) throw Error();
        if (share) {
          const published = await shareUploadedStudentClip(id, true).catch(
            () => false,
          );
          if (!published) {
            dialog.current?.close();
            router.push("/account-privacy?result=share_saved_private");
            return;
          }
          dialog.current?.close();
          router.push("/builder-feed?student=" + id);
        } else {
          dialog.current?.close();
          router.push("/account-privacy?result=clip_saved");
        }
      } catch {
        setMessage(
          "Couldn’t confirm this upload. Check your profile before trying again.",
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    setMessage("Uploading your clip…");
    let cleanupClip: (() => Promise<unknown>) | undefined;
    try {
      const id = crypto.randomUUID();
      const client = createBrowserSupabaseClient();
      const storage = client.storage.from(clipBucket);
      setMessage("Preparing upload…");
      const path = await reserveClip(id);
      if (!path) {
        setMessage(
          "Upload unavailable. The pilot limit is five attempts a day.",
        );
        return;
      }
      cleanupClip = () => storage.remove([path]);
      const {
        data: { session },
        error,
      } = await client.auth.getSession();
      if (error || !session) throw Error();
      setMessage("Uploading… 0%");
      await uploadBuilderClip(clip, path, session.access_token, (percent) =>
        setMessage(`Uploading… ${percent}%`),
      );
      setMessage("Adding the clip to the feed…");
      const title = caption.slice(0, 90) || "My build";
      const audience =
        publicAudience && data.get("audience") === "public"
          ? "public"
          : "signed-in";
      if (
        !(await publishClip(
          id,
          title,
          caption || "A build in progress.",
          audience,
        ))
      )
        throw Error();
      dialog.current?.close();
      router.replace(`/builder-feed?posted=${id}`, { scroll: false });
    } catch {
      if (cleanupClip) await cleanupClip().catch(() => undefined);
      setMessage(
        "Couldn’t post this clip. It’s still here if you want to retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  useImperativeHandle(launcherRef, () => () => {
    setMessage("");
    dialog.current?.showModal();
    window.dispatchEvent(new Event("builder-capture-change"));
    if (!permissionRequired) void openCamera();
  });

  return (
    <dialog
      ref={dialog}
      className={`${styles.dialog} ${styles.capture}`}
      data-feed-composer=""
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClose={() => {
        compression.current?.abort();
        setCompressing(false);
        stopCamera();
        resetClip();
        setMessage("");
        window.dispatchEvent(new Event("builder-capture-change"));
      }}
    >
      <div className={styles.captureTop}>
        <h2>
          {permissionRequired
            ? "Post a build"
            : compressing
              ? "Preparing clip"
              : clip
                ? "Review clip"
                : "Camera"}
        </h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          Close
        </button>
      </div>
      <input
        ref={gallery}
        type="file"
        accept="video/*"
        aria-label="Gallery video"
        hidden
        onChange={(e) => {
          accept(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      <input
        ref={nativeCamera}
        type="file"
        accept="video/*"
        capture="environment"
        aria-label="Phone camera video"
        hidden
        onChange={(e) => {
          accept(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      {permissionRequired ? (
        <div className={styles.captureBottom}>
          <p role="status">
            Posting is currently unavailable for your account.
          </p>
          {canStartSharing && (
            <Link href={sharingSetupHref}>Set up project sharing</Link>
          )}
        </div>
      ) : !clip ? (
        <>
          <div className={styles.captureStage}>
            <video
              ref={camera}
              autoPlay
              muted
              playsInline
              aria-label="Camera preview"
            />
            {!ready && (
              <span aria-hidden="true">
                <Icon name="feed" />
              </span>
            )}
          </div>
          <div className={styles.captureBottom}>
            <button
              type="button"
              disabled={recording || compressing}
              onClick={() => nativeCamera.current?.click()}
            >
              Phone camera
            </button>
            <button
              type="button"
              className={styles.record}
              disabled={!ready || compressing}
              aria-label={recording ? "Stop recording" : "Record video"}
              onClick={record}
            >
              {recording ? <Icon name="pause" /> : <span />}
            </button>
            <button
              type="button"
              disabled={recording || compressing}
              onClick={() => gallery.current?.click()}
            >
              Gallery
            </button>
          </div>
          {!compressing && (
            <small>
              {studentProject
                ? "One minute maximum. Sound is removed before uploading."
                : "Keep it around 90 seconds. Two minutes maximum."}
            </small>
          )}
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy)
              void upload(
                new FormData(e.currentTarget),
                (e.nativeEvent as SubmitEvent).submitter,
              );
          }}
        >
          <div className={styles.captureStage}>
            <video
              src={preview}
              controls
              playsInline
              aria-label="Selected clip"
            />
          </div>
          {!studentProject && (
            <>
              <label>
                Add a caption (optional)
                <textarea
                  name="caption"
                  maxLength={350}
                  rows={2}
                  aria-describedby="builder-feed-mention-help"
                />
              </label>
              <small id="builder-feed-mention-help">
                Type @username to tag a builder in your caption.
              </small>
            </>
          )}
          {studentProject?.canShare && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="projectAcknowledged" />
              This clip shows what I built, tested, or improved. It doesn’t show
              faces, names, contact details, or school identifiers. Approved
              PipuPath participants who know my exact @username can find it.
            </label>
          )}
          {!studentProject && publicAudience && !onPreviewPost && (
            <fieldset className="my-3 space-y-2 text-sm">
              <legend className="font-semibold">Who can watch?</legend>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="audience"
                  value="signed-in"
                  defaultChecked
                />
                Signed-in only
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="audience" value="public" />
                Make public
              </label>
              <small>
                Anyone can watch a public video without an account. Only make it
                public if you have permission from everyone shown and it
                contains no private information.
              </small>
            </fieldset>
          )}
          <div className={styles.captureBottom}>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                resetClip();
                setMessage("");
                requestAnimationFrame(() => void openCamera());
              }}
            >
              Choose again
            </button>
            {studentProject ? (
              <>
                <button type="submit" disabled={busy}>
                  Save privately
                </button>
                {studentProject.canShare ? (
                  <button
                    type="submit"
                    className={styles.primary}
                    data-project-share="true"
                    disabled={busy}
                  >
                    Post to feed
                  </button>
                ) : null}
              </>
            ) : (
              <button type="submit" className={styles.primary} disabled={busy}>
                {onPreviewPost ? "Post to this preview" : "Post to feed"}
              </button>
            )}
          </div>
        </form>
      )}
      <p role="status">{message}</p>
      {onPreviewPost && (
        <small>
          Preview only. Your clip stays in this tab and disappears when you
          reload.
        </small>
      )}
    </dialog>
  );
}
