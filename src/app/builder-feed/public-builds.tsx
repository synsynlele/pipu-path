"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  welcomePage,
  type WelcomePage,
} from "@/modules/builder-feed/welcome-page-contract";

export function PublicBuilds({ page }: { page: WelcomePage }) {
  const [clips, setClips] = useState(page.clips);
  const [next, setNext] = useState(page.next);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const active = useRef(false);
  const more = useRef<HTMLButtonElement>(null);
  const load = useCallback(async () => {
    if (!next || active.current) return;
    active.current = true;
    setBusy(true);
    setError(false);
    try {
      const params = new URLSearchParams({ at: next.at, id: next.id });
      const response = await fetch(`/api/builder-feed/welcome-page?${params}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const incoming = welcomePage.parse(await response.json());
      setClips((previous) => {
        const known = new Set(previous.map((clip) => clip.id));
        return [
          ...previous,
          ...incoming.clips.filter((clip) => !known.has(clip.id)),
        ];
      });
      setNext(incoming.next);
    } catch {
      setError(true);
    } finally {
      active.current = false;
      setBusy(false);
    }
  }, [next]);

  useEffect(() => {
    if (!next || error || !more.current || !("IntersectionObserver" in window))
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void load();
      },
      { rootMargin: "200px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [next, load, error]);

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
