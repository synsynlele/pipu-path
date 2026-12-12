"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./feed-icon";
import styles from "./screen.module.css";

export function GuestReel({
  clip,
  muted,
  toggleSound,
}: {
  clip: { title: string; src: string };
  muted: boolean;
  toggleSound: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const pausedByViewer = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const card = el.closest("article");
    if (!card) return;
    let visible = false;
    const sync = () => {
      if (!visible || document.hidden) {
        el.pause();
      } else if (
        !pausedByViewer.current &&
        !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches &&
        el.paused &&
        !el.ended
      ) {
        void el.play().catch(() => undefined);
      }
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = (entry?.intersectionRatio ?? 0) >= 0.75;
        sync();
      },
      { root: card.closest("[data-feed-scroll]"), threshold: [0, 0.75, 1] },
    );
    observer.observe(card);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [clip.src]);

  return (
    <article className={styles.reel} aria-label={clip.title}>
      <div className={styles.media}>
        <video
          ref={video}
          src={clip.src}
          aria-label={clip.title}
          muted={muted}
          playsInline
          preload="none"
          onPlay={() => {
            setPlaying(true);
            setFailed(false);
          }}
          onPause={() => setPlaying(false)}
          onEnded={(event) => {
            setPlaying(false);
            if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
              return;
            const next =
              event.currentTarget.closest("article")?.nextElementSibling;
            if (next?.matches("article"))
              next.scrollIntoView({ block: "start", behavior: "smooth" });
          }}
        />
      </div>
      <div className={styles.videoControls}>
        <button
          type="button"
          aria-label={playing ? "Pause video" : "Play video"}
          onClick={() => {
            const el = video.current;
            if (!el) return;
            pausedByViewer.current = !el.paused;
            if (el.paused) void el.play().catch(() => setFailed(true));
            else el.pause();
          }}
        >
          <Icon name={playing ? "pause" : "play"} />
        </button>
        <button
          type="button"
          onClick={toggleSound}
          aria-label={muted ? "Turn sound on" : "Mute video"}
        >
          <Icon name={muted ? "mute" : "sound"} />
        </button>
      </div>
      <div className={`${styles.story} ${styles.guestStory}`}>
        <h2>{clip.title}</h2>
        {failed && (
          <p role="status">Couldn’t play this video. Tap play to try again.</p>
        )}
      </div>
    </article>
  );
}
