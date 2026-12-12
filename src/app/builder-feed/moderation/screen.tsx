"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { reviewFeedReport } from "@/modules/builder-feed/actions";
import type {
  FeedCommentReport,
  FeedReport,
} from "@/modules/builder-feed/contract";
import styles from "../screen.module.css";

const labels = {
  private_info: "Private information",
  harassment: "Harassment",
  unsafe: "Unsafe content",
  other: "Other",
};
export function ModerationList({
  reports,
  comments = [],
}: {
  reports: FeedReport[];
  comments?: FeedCommentReport[] | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function review(
    id: string,
    decision: "remove" | "retain",
    subject: "clip" | "comment" = "clip",
  ) {
    if (
      decision === "remove" &&
      !window.confirm(
        subject === "clip"
          ? "Hide this reported clip from the feed?"
          : "Hide this reported comment?",
      )
    )
      return;
    setPending(true);
    try {
      if (!(await reviewFeedReport(id, decision, subject))) throw Error();
      setMessage(
        decision === "remove"
          ? subject === "clip"
            ? "Clip hidden from the feed."
            : "Comment hidden."
          : "Report reviewed. Content remains visible.",
      );
      router.refresh();
    } catch {
      setMessage("Review could not be saved. Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className={styles.activityList}>
      <h1>Builder Feed reports</h1>
      <p role="status">{message}</p>
      {!reports.length ? (
        <p>No open video reports.</p>
      ) : (
        <ul>
          {reports.map((x) => (
            <li key={x.id}>
              <Link
                href={`/builder-feed?post=${x.id}&author=${x.author}&from=moderation`}
                prefetch={false}
              >
                {x.title} · @{x.handle}
              </Link>
              <p>
                {x.reports} {x.reports === 1 ? "report" : "reports"} ·{" "}
                {x.reasons.map((r) => labels[r]).join(", ")}
              </p>
              <button
                disabled={pending}
                onClick={() => void review(x.id, "retain")}
              >
                Keep visible
              </button>
              <button
                disabled={pending}
                onClick={() => void review(x.id, "remove")}
              >
                Hide clip
              </button>
            </li>
          ))}
        </ul>
      )}
      <h2>Reported comments</h2>
      {comments === null ? (
        <p>Comment reports are temporarily unavailable.</p>
      ) : !comments.length ? (
        <p>No open comment reports.</p>
      ) : (
        <ul>
          {comments.map((entry) => (
            <li key={entry.id}>
              <Link
                href={`/builder-feed?post=${entry.post}&author=${entry.post_author}&from=moderation`}
                prefetch={false}
              >
                {entry.title}
              </Link>
              <p>{entry.body}</p>
              <p>
                {entry.reports} {entry.reports === 1 ? "report" : "reports"}
              </p>
              <button
                disabled={pending}
                onClick={() => void review(entry.id, "retain", "comment")}
              >
                Keep comment
              </button>
              <button
                disabled={pending}
                onClick={() => void review(entry.id, "remove", "comment")}
              >
                Hide comment
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
