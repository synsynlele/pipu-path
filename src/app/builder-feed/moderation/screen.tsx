"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { reviewFeedReport } from "@/modules/builder-feed/actions";
import type { FeedReport } from "@/modules/builder-feed/contract";
import styles from "../screen.module.css";

const labels = {
  private_info: "Private information",
  harassment: "Harassment",
  unsafe: "Unsafe content",
  other: "Other",
};
export function ModerationList({ reports }: { reports: FeedReport[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function review(id: string, decision: "remove" | "retain") {
    if (
      decision === "remove" &&
      !window.confirm("Hide this reported clip from the feed?")
    )
      return;
    setPending(true);
    try {
      if (!(await reviewFeedReport(id, decision))) throw Error();
      setMessage(
        decision === "remove"
          ? "Clip hidden from the feed."
          : "Report reviewed. Clip remains visible.",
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
        <p>No open reports.</p>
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
    </div>
  );
}
