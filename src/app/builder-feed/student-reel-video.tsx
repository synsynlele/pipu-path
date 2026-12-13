"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./feed-icon";
import styles from "./screen.module.css";
import { finishReel } from "./advance-reel";

export function StudentReelVideo({
  id,
  feedPlayback,
  overlay,
}: {
  id: string;
  feedPlayback?: boolean;
  overlay?: boolean;
}) {
  const media = useRef<HTMLVideoElement>(null);
  const visible = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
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
    <>
      <video
        ref={media}
        aria-label="Project video"
        src={`/api/builder-feed/student-clip?draft=${id}`}
        preload="none"
        muted={muted}
        playsInline
        controls={!overlay}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={(event) => {
          setPlaying(false);
          if (
            feedPlayback &&
            visible.current &&
            !document.hidden &&
            !window.matchMedia("(prefers-reduced-motion: reduce)").matches
          )
            finishReel(event.currentTarget);
        }}
      />
      {overlay && (
        <div className={styles.videoControls}>
          <button
            type="button"
            aria-label={playing ? "Pause video" : "Play video"}
            onClick={() => {
              const video = media.current;
              if (!video) return;
              if (video.paused) void video.play().catch(() => undefined);
              else video.pause();
            }}
          >
            <Icon name={playing ? "pause" : "play"} />
          </button>
          <button
            type="button"
            aria-label={muted ? "Turn sound on" : "Mute video"}
            onClick={() => setMuted(!muted)}
          >
            <Icon name={muted ? "mute" : "sound"} />
          </button>
        </div>
      )}
    </>
  );
}
