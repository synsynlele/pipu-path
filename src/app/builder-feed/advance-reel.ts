"use client";

export function nextPlayableReel(
  card: Element,
  direction: "next" | "previous" = "next",
) {
  const sibling =
    direction === "next" ? "nextElementSibling" : "previousElementSibling";
  let next = card[sibling];
  while (next && !next.matches("article[data-playable]")) next = next[sibling];
  return next;
}

export function moveReel(
  card: Element,
  direction: "next" | "previous",
  manual = false,
) {
  const feed = card.closest("[data-feed-scroll]");
  if (!feed) return false;
  const next = nextPlayableReel(card, direction);
  // An ended clip should immediately hand the viewport to the next player.
  // Manual navigation can animate when the viewer allows motion.
  const behavior =
    manual && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
      ? "smooth"
      : "instant";
  if (next instanceof HTMLElement) {
    next.scrollIntoView({ block: "start", behavior });
    if (manual) next.focus({ preventScroll: true });
    return true;
  }
  if (direction === "previous") return false;
  const continuation = feed.querySelector<HTMLElement>("[data-feed-next-page]");
  if (continuation?.matches("[data-feed-continuation]"))
    continuation.scrollIntoView({ block: "start", behavior });
  else continuation?.click();
  return Boolean(continuation);
}

export function finishReel(video: HTMLVideoElement) {
  const card = video.closest("article");
  const feed = card?.closest("[data-feed-scroll]");
  if (!card || !feed || moveReel(card, "next")) return;
  if (feed.querySelectorAll("article[data-playable]").length === 1) {
    // A one-video feed has nowhere to advance and needs no further fetch.
    video.currentTime = 0;
    void video.play().catch(() => undefined);
  }
}
