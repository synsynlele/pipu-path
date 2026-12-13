"use client";

import { useEffect, useRef } from "react";
import { finishReel } from "./advance-reel";

export function StudentReelVideo({
  id,
  feedPlayback,
}: {
  id: string;
  feedPlayback?: boolean;
}) {
  const media = useRef<HTMLVideoElement>(null);
  const visible = useRef(false);
  useEffect(() => {
    const el = media.current;
    const article = el?.closest("article");
    const feed = article?.closest("[data-feed-scroll]");
    if (
      !feedPlayback ||
      !el ||
      !article ||
      !feed ||
      !("IntersectionObserver" in window)
    )
      return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const play = () => {
      if (!document.hidden && !motion.matches)
        void el.play().catch(() => undefined);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        const onScreen = (entry?.intersectionRatio ?? 0) >= 0.75;
        if (!onScreen) {
          el.pause();
          if (visible.current && !document.hidden && el.readyState > 0)
            el.currentTime = 0;
        } else if (!visible.current) play();
        visible.current = onScreen;
      },
      { root: feed, threshold: 0.75 },
    );
    observer.observe(article);
    let resume = false;
    const onVisibility = () => {
      if (document.hidden) {
        resume = !el.paused;
        el.pause();
      } else if (visible.current && resume) {
        resume = false;
        play();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [feedPlayback]);
  return (
    <video
      ref={media}
      aria-label="Project video"
      src={`/api/builder-feed/student-clip?draft=${id}`}
      preload="none"
      muted
      playsInline
      controls
      onEnded={(event) => {
        if (
          feedPlayback &&
          visible.current &&
          !document.hidden &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          finishReel(event.currentTarget);
      }}
    />
  );
}
