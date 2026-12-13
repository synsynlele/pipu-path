"use client";

import { finishReel } from "./advance-reel";
import { useClipSource } from "./use-clip-source";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./feed-icon";
import styles from "./screen.module.css";

export function GuestReel({
  clip,
  muted,
  toggleSound,
}: {
  clip: { id?: string; title: string; src: string };
  muted: boolean;
  toggleSound: () => void;
}) {
  const { src, stale, refresh } = useClipSource(clip.src, clip.id);
  const video = useRef<HTMLVideoElement>(null);
  const pausedByViewer = useRef(false);
  const visibleClip = useRef(false);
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
        if (el.error || stale())
          void refresh().then((ok) => {
            if (!ok && el.error) setFailed(true);
          });
        else void el.play().catch(() => undefined);
      }
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = (entry?.intersectionRatio ?? 0) >= 0.75;
        if (
          !visible &&
          visibleClip.current &&
          !document.hidden &&
          el.readyState > 0
        ) {
          el.currentTime = 0;
          pausedByViewer.current = false;
        }
        visibleClip.current = visible;
        sync();
      },
      { root: card.closest("[data-feed-scroll]"), threshold: [0, 0.75, 1] },
    );
    observer.observe(card);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("focus", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("focus", sync);
    };
  }, [src, stale, refresh]);

  return (
    <article
      className={styles.reel}
      aria-label={clip.title}
      data-playable
      data-clip-id={clip.id}
    >
      <div className={styles.media}>
        <video
          ref={video}
          src={src ?? undefined}
          onError={() => {
            if (
              !document.hidden &&
              visibleClip.current &&
              !pausedByViewer.current
            )
              void refresh().then((ok) => {
                if (!ok) setFailed(true);
              });
          }}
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
            if (
              visibleClip.current &&
              !document.hidden &&
              !pausedByViewer.current &&
              !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
            )
              finishReel(event.currentTarget);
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
            if (el.paused) {
              if (el.error || stale())
                void refresh().then((ok) => {
                  if (!ok) setFailed(true);
                });
              else void el.play().catch(() => setFailed(true));
            } else el.pause();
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
