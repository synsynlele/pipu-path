"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  welcomePage,
  type WelcomePage,
} from "@/modules/builder-feed/welcome-page-contract";

import { nextDiscoveryCycle } from "@/modules/builder-feed/feed-order";
import { GuestReel } from "./guest-reel";
import styles from "./screen.module.css";

export function PublicReels({ clips }: { clips: WelcomePage["clips"] }) {
  const [muted, setMuted] = useState(true);
  return clips.map((clip) => (
    <GuestReel
      key={clip.id}
      clip={clip}
      muted={muted}
      toggleSound={() => setMuted((value) => !value)}
    />
  ));
}

export function PublicBuilds({
  page,
  reels = false,
  mix,
  initialCycle = 0,
}: {
  page: WelcomePage;
  reels?: boolean;
  mix?: string;
  initialCycle?: number;
}) {
  const [muted, setMuted] = useState(true);
  const [clips, setClips] = useState(page.clips);
  const [next, setNext] = useState(page.next);
  const [cycle, setCycle] = useState(initialCycle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const active = useRef(false);
  const more = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);
  const restore = useRef<{ id: string; top: number } | "top" | null>(null);
  const canRestart = reels && !!mix && !next && clips.length > 1;
  useLayoutEffect(() => {
    const container = root.current;
    const target = restore.current;
    restore.current = null;
    if (!container || !target) return;
    if (target === "top") {
      container.scrollTop = 0;
      return;
    }
    const anchor = [...container.children].find(
      (child) =>
        child instanceof HTMLElement && child.dataset.clipId === target.id,
    );
    if (anchor)
      container.scrollTop += anchor.getBoundingClientRect().top - target.top;
  }, [clips]);
  const load = useCallback(async () => {
    if ((!next && !canRestart) || active.current) return;
    active.current = true;
    setBusy(true);
    setError(false);
    try {
      const run = canRestart ? nextDiscoveryCycle(cycle) : cycle;
      const params = next
        ? new URLSearchParams({ at: next.at, id: next.id })
        : new URLSearchParams({ start: "1" });
      if (mix) params.set("mix", mix);
      if (run) params.set("cycle", String(run));
      const response = await fetch(`/api/builder-feed/welcome-page?${params}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const incoming = welcomePage.parse(await response.json());
      if (canRestart) {
        restore.current = "top";
        setClips(incoming.clips);
        setCycle(run);
      } else {
        const known = new Set(clips.map((clip) => clip.id));
        const added = incoming.clips.filter((clip) => !known.has(clip.id));
        const combined = [...clips, ...added];
        const remove = reels ? Math.max(0, combined.length - 24) : 0;
        const container = root.current;
        const tail = more.current?.parentElement;
        if (reels && container && tail && added.length) {
          const bounds = container.getBoundingClientRect();
          const ending = tail.getBoundingClientRect();
          const overlap =
            Math.min(bounds.bottom, ending.bottom) -
            Math.max(bounds.top, ending.top);
          if (ending.height && overlap / ending.height >= 0.6) {
            restore.current = { id: added[0].id, top: bounds.top };
          } else if (remove) {
            const id = combined[remove].id;
            const anchor = [...container.children].find(
              (child) =>
                child instanceof HTMLElement && child.dataset.clipId === id,
            );
            if (anchor)
              restore.current = { id, top: anchor.getBoundingClientRect().top };
          }
        }
        if (added.length) setClips(combined.slice(remove));
        // A sparse/incomplete storage response must not auto-fetch in a loop.
        if (!added.length && incoming.next) setError(true);
      }
      setNext(incoming.next);
    } catch {
      setError(true);
    } finally {
      active.current = false;
      setBusy(false);
    }
  }, [next, canRestart, cycle, mix, clips, reels]);

  useEffect(() => {
    if (
      (!next && !canRestart) ||
      busy ||
      error ||
      !more.current ||
      !("IntersectionObserver" in window)
    )
      return;
    const node = reels ? more.current.parentElement : more.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (
          !entry?.isIntersecting ||
          (reels && entry.intersectionRatio < 0.6) ||
          document.hidden
        )
          return;
        observer.disconnect();
        void load();
      },
      {
        root: reels ? (root.current ?? null) : null,
        rootMargin: reels ? "0px" : "200px",
        threshold: reels ? 0.6 : 0,
      },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [next, canRestart, busy, load, error, reels]);

  if (reels)
    return (
      <section
        aria-label="Public builds"
        ref={root}
        className={styles.reels}
        data-feed-scroll
      >
        {clips.length === 0 && !next && (
          <div className={styles.empty}>Public builds will appear here.</div>
        )}
        {clips.map((clip) => (
          <GuestReel
            key={`${cycle}:${clip.id}`}
            clip={clip}
            muted={muted}
            toggleSound={() => setMuted((value) => !value)}
          />
        ))}
        {(next || canRestart) && (
          <div
            className={styles.feedTail}
            data-feed-next-page
            data-feed-continuation
          >
            <button
              ref={more}
              type="button"
              className="min-h-11 px-4"
              disabled={busy}
              onClick={() => void load()}
            >
              {busy
                ? "Loading more…"
                : error
                  ? "Try loading more again"
                  : canRestart
                    ? "See another mix"
                    : "Load more builds"}
            </button>
          </div>
        )}
      </section>
    );
  if (!clips.length && !next) return null;
  return (
    <section aria-label="Public builds" className="space-y-4">
      <h2 className="text-lg font-bold">See what builders are making</h2>
      {clips.map(({ id, title, src }) => (
        <article key={id} className="space-y-2 rounded-2xl bg-[#101d3d] p-3">
          <h3 className="font-semibold">{title}</h3>
          <video
            className="max-h-[60dvh] w-full rounded-xl bg-black"
            src={src}
            aria-label={title}
            controls
            playsInline
            preload="none"
          />
        </article>
      ))}
      {next && (
        <button
          ref={more}
          type="button"
          className="min-h-11 rounded-xl px-4 text-sm font-semibold text-[#ffd987]"
          disabled={busy}
          onClick={() => void load()}
        >
          {busy
            ? "Loading more…"
            : error
              ? "Try loading more again"
              : "Load more builds"}
        </button>
      )}
    </section>
  );
}
