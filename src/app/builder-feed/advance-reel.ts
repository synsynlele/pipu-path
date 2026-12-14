"use client";

export function nextPlayableReel(card: Element) {
  let next = card.nextElementSibling;
  while (next && !next.matches("article[data-playable]"))
    next = next.nextElementSibling;
  return next;
}

export function finishReel(video: HTMLVideoElement) {
  const card = video.closest("article");
  const feed = card?.closest("[data-feed-scroll]");
  if (!card || !feed) return;
  const next = nextPlayableReel(card);
  const continuation = feed.querySelector<HTMLElement>("[data-feed-next-page]");
  if (next) next.scrollIntoView({ block: "start", behavior: "smooth" });
  else if (continuation?.matches("[data-feed-continuation]"))
    continuation.scrollIntoView({ block: "start", behavior: "smooth" });
  else if (continuation) continuation.click();
  else if (feed.querySelectorAll("article[data-playable]").length === 1) {
    // A one-video feed has nowhere to advance and needs no further fetch.
    video.currentTime = 0;
    void video.play().catch(() => undefined);
  }
}
