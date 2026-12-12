"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/brand/brand-mark";
import {
  hideReportedPreview,
  sendPreviewFeedback,
} from "@/modules/builder-feed/wider-preview-actions";
import styles from "./screen.module.css";

function Example({
  id,
  title,
  src,
}: {
  id: string;
  title: string;
  src: string;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [reported, setReported] = useState(false);
  async function respond(choice: string) {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await sendPreviewFeedback(id, choice))) throw Error();
      if (choice === "report") setReported(true);
      setNote(
        choice === "report"
          ? "Reported. The reviewer can take a look."
          : "Thanks. Your feedback is saved.",
      );
    } catch {
      setNote("Couldn’t save that. Try again.");
    } finally {
      setBusy(false);
    }
  }
  if (reported) return <p role="status">{note}</p>;
  return (
    <article className={styles.widerExample} aria-label={title}>
      <h2>{title}</h2>
      <video aria-label={title} src={src} controls playsInline preload="none" />
      <Link href="/real-quests" prefetch={false}>
        Try my own version
      </Link>
      <div className={styles.widerFeedback}>
        <button disabled={busy} onClick={() => void respond("inspired")}>
          I want to try this
        </button>
        <button disabled={busy} onClick={() => void respond("unclear")}>
          Hard to follow
        </button>
        <button disabled={busy} onClick={() => void respond("report")}>
          Report clip
        </button>
      </div>
      {note && <p role="status">{note}</p>}
    </article>
  );
}
export function WiderPreview({
  clips,
}: {
  clips: { id: string; title: string; src: string }[];
}) {
  return (
    <main id="main-content" className={styles.shell}>
      <header className={`${styles.bar} ${styles.brandBar}`}>
        <BrandMark href="/builder-feed" inverse className={styles.feedBrand} />
      </header>
      <section className={styles.profilePage}>
        <div className={styles.previewContent}>
          <h1>Builder Feed</h1>
          <p>
            Watch a build, tell us what helped, or try your own version in
            Quests. Posting isn’t part of this test.
          </p>
          {clips.length ? (
            clips.map((clip) => <Example key={clip.id} {...clip} />)
          ) : (
            <p>No example clips are ready to watch.</p>
          )}
          <Link href="/real-quests" prefetch={false}>
            Open Real Quests
          </Link>
        </div>
      </section>
    </main>
  );
}
export function PreviewReports({
  reports,
}: {
  reports: {
    id: string;
    title: string;
    reports: number;
    inspired: number;
    unclear: number;
  }[];
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function hide(id: string) {
    if (
      busy ||
      !window.confirm("Hide this example from the signed-in Feed preview?")
    )
      return;
    setBusy(true);
    try {
      if (!(await hideReportedPreview(id))) throw Error();
      setNote("Example hidden.");
      router.refresh();
    } catch {
      setNote("Couldn’t hide the example. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.activityList}>
      <h2>Feed preview feedback</h2>
      {!reports.length && <p>No example feedback yet.</p>}
      {reports.map((report) => (
        <div key={report.id}>
          <p>
            {report.title}: {report.inspired} want to try it · {report.unclear}{" "}
            hard to follow · {report.reports} reported
          </p>
          {report.reports > 0 && (
            <button disabled={busy} onClick={() => void hide(report.id)}>
              Hide example
            </button>
          )}
        </div>
      ))}
      {note && <p role="status">{note}</p>}
    </section>
  );
}
