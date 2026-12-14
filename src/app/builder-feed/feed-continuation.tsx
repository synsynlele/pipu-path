"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import styles from "./screen.module.css";

export function FeedContinuation({ href }: { href: string }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const node = link.current;
    const tail = node?.parentElement;
    const root = tail?.closest("[data-feed-scroll]");
    if (!node || !tail || !root || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry || entry.intersectionRatio < 0.6 || document.hidden) return;
        observer.disconnect();
        node.click();
      },
      { root, threshold: 0.6 },
    );
    observer.observe(tail);
    return () => observer.disconnect();
  }, [href]);
  return (
    <div className={styles.feedTail} data-feed-next-page data-feed-continuation>
      <Link ref={link} href={href} replace prefetch={false} scroll={false}>
        Continue feed
      </Link>
    </div>
  );
}
