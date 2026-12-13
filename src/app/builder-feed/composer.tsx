"use client";

import { useCallback, useRef, useState } from "react";
import type { ComposerDialog } from "./composer-dialog";
import styles from "./screen.module.css";

export type ComposerProps = {
  studentProject?: { canShare: boolean; draft?: string };
  onPreviewPost?: (file: File, caption: string) => void;
  publicAudience?: boolean;
  permissionRequired?: boolean;
  canStartSharing?: boolean;
  sharingSetupHref?: string;
};

export function Composer(props: ComposerProps = {}) {
  const [Dialog, setDialog] = useState<typeof ComposerDialog | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const openDialog = useRef<(() => void) | null>(null);
  const queued = useRef(false);
  const setLauncher = useCallback((open: (() => void) | null) => {
    openDialog.current = open;
    if (open && queued.current) {
      queued.current = false;
      open();
    }
  }, []);

  async function open() {
    if (openDialog.current) {
      openDialog.current();
      return;
    }
    if (queued.current) return;
    queued.current = true;
    setStatus("loading");
    try {
      const { ComposerDialog } = await import("./composer-dialog");
      setDialog(() => ComposerDialog);
      setStatus("idle");
    } catch {
      queued.current = false;
      setStatus("error");
    }
  }

  return (
    <>
      <button
        className={`${styles.primary} ${styles.centerPost}`}
        aria-label={
          props.studentProject?.draft ? "Add a project clip" : "Post a build"
        }
        aria-busy={status === "loading" ? true : undefined}
        onClick={() => void open()}
      >
        <span aria-hidden="true" className={styles.buildMark}>
          ⚒️
        </span>
      </button>
      {status !== "idle" && (
        <span role="status" className="sr-only">
          {status === "loading"
            ? "Opening camera…"
            : "Couldn’t open the composer. Tap Post to try again."}
        </span>
      )}
      {Dialog && <Dialog {...props} launcherRef={setLauncher} />}
    </>
  );
}
