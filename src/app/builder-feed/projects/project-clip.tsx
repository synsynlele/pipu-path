"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { compressBuilderClip } from "@/modules/builder-feed/compress-clip";
import { reserveStudentClip } from "@/modules/builder-feed/student-draft-actions";

export function ProjectClip({ draft }: { draft: string }) {
  const router = useRouter();
  const active = useRef<AbortController | null>(null);
  const [preview, setPreview] = useState<{ clip: File; url: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => () => active.current?.abort(), []);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );

  async function prepare(file: File | undefined) {
    if (!file || busy) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setPreview(null);
    setStatus("Preparing a silent copy…");
    try {
      const clip = await compressBuilderClip(
        file,
        controller.signal,
        undefined,
        { privateProject: true },
      );
      if (controller.signal.aborted) return;
      setPreview({ clip, url: URL.createObjectURL(clip) });
      setStatus("Check the clip before saving it.");
    } catch (err) {
      if (!controller.signal.aborted)
        setStatus(
          err instanceof Error ? err.message : "Could not prepare that clip.",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function upload() {
    if (!preview || busy) return;
    setBusy(true);
    setStatus("Uploading your private clip…");
    try {
      const path = await reserveStudentClip(draft);
      if (!path)
        throw new Error(
          "Private clip uploads aren’t available for this draft.",
        );
      const { error } = await createBrowserSupabaseClient()
        .storage.from("student-project-clips")
        .upload(path, preview.clip, {
          contentType: preview.clip.type,
          upsert: false,
        });
      if (error) throw new Error("Could not save the clip. Try again.");
      setStatus("Private clip saved.");
      setPreview(null);
      router.refresh();
    } catch (err) {
      setStatus(
        err instanceof Error ? err.message : "Could not save the clip.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2">
      <p className="text-muted text-sm">
        Show only your project, not faces, names, or school information. The
        saved clip is silent and stays private unless you choose to share it.
      </p>
      <label className="block text-sm font-medium">
        Choose from Gallery
        <input
          className="block w-full text-sm"
          type="file"
          accept="video/*"
          disabled={busy}
          onChange={(e) => {
            void prepare(e.currentTarget.files?.[0]);
          }}
        />
      </label>
      <label className="block text-sm font-medium">
        Open Camera
        <input
          className="block w-full text-sm"
          type="file"
          accept="video/*"
          capture="environment"
          disabled={busy}
          onChange={(e) => {
            void prepare(e.currentTarget.files?.[0]);
          }}
        />
      </label>
      <p role="status" className="text-sm">
        {status}
      </p>
      {preview ? (
        <>
          <video
            aria-label="Review your silent project clip"
            className="w-full rounded-lg"
            src={preview.url}
            controls
            muted
            playsInline
          />
          <Button type="button" disabled={busy} onClick={() => void upload()}>
            Save private clip
          </Button>
        </>
      ) : null}
    </div>
  );
}
