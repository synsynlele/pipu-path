"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import type { FeedNotice } from "@/modules/builder-feed/contract";
import { Icon } from "./feed-icon";
import styles from "./screen.module.css";

const signal = "pipu-activity-read";
function listen(fn: () => void) {
  window.addEventListener("storage", fn);
  window.addEventListener(signal, fn);
  return () => {
    window.removeEventListener("storage", fn);
    window.removeEventListener(signal, fn);
  };
}
function read(key: string) {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

export function ActivityBell({
  account,
  latest,
}: {
  account: string;
  latest?: string;
}) {
  const seen = useSyncExternalStore(
    listen,
    () => read("pipu.activity." + account),
    () => 0,
  );
  const fresh = !!latest && Date.parse(latest) > seen;
  return (
    <Link
      prefetch={false}
      href="/builder-feed/profile?activity=1"
      className={styles.activityBell}
      aria-label={fresh ? "Activity, new updates" : "Activity"}
    >
      <Icon name="bell" />
      <span>Activity</span>
      {fresh && <i aria-hidden="true" />}
    </Link>
  );
}

const labels = {
  like: "liked your build",
  repost: "reposted your build",
  comment: "commented on your build",
  follow: "followed you",
};
const icons = {
  like: "heart",
  repost: "repost",
  comment: "comment",
  follow: "profile",
} as const;

export function ActivityList({
  account,
  notices,
}: {
  account: string;
  notices: FeedNotice[] | null;
}) {
  const latest = notices?.[0]?.happened;
  useEffect(() => {
    if (!latest) return;
    const key = "pipu.activity." + account;
    try {
      localStorage.setItem(
        key,
        String(Math.max(read(key), Date.parse(latest))),
      );
      window.dispatchEvent(new Event(signal));
    } catch {
      // Activity is still usable with device storage disabled.
    }
  }, [account, latest]);
  return (
    <div className={styles.activityList}>
      <Link
        prefetch={false}
        href="/builder-feed/profile"
        className={styles.activityBack}
      >
        Back to Profile
      </Link>
      <h1>
        <Icon name="bell" /> Activity
      </h1>
      <p>Recent likes, reposts, comments and follows.</p>
      {notices === null ? (
        <p role="status">Activity could not load. Reopen it to try again.</p>
      ) : !notices.length ? (
        <p>No activity yet. New interactions will show up here.</p>
      ) : (
        <ul>
          {notices.map((n) => {
            const others = n.total - 1;
            const href = n.post
              ? `/builder-feed?post=${n.post}${n.comment ? "&comment=" + n.comment : ""}`
              : `/builder-feed/profile?builder=${n.actor}`;
            return (
              <li key={[n.kind, n.post, n.actor, n.comment].join(":")}>
                <Link prefetch={false} href={href}>
                  <Icon name={icons[n.kind]} />
                  <span>
                    <strong>
                      {n.names[0]}
                      {others > 0
                        ? ` and ${others} ${others === 1 ? "other" : "others"}`
                        : ""}
                    </strong>{" "}
                    {labels[n.kind]}
                    {n.title && <small>{n.title}</small>}
                  </span>
                </Link>
                {n.kind === "like" && n.names.length > 1 && (
                  <details>
                    <summary>See who liked</summary>
                    <p>
                      {n.names.join(", ")}
                      {n.total > n.names.length
                        ? ` and ${n.total - n.names.length} more`
                        : ""}
                    </p>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
