"use client";

import {
  discoveryCycle,
  nextDiscoveryCycle,
} from "@/modules/builder-feed/feed-order";

const key = "pipupath.discover.cycle";
let inMemory: number | null = null;

// The tab stores only the current number, never viewing history or content IDs.
export function rememberDiscoverCycle(cycle: number) {
  inMemory = cycle;
  try {
    window.sessionStorage.setItem(key, String(cycle));
  } catch {
    // Continue in memory when storage is unavailable.
  }
}

export function discoverReturnHref(href = "/builder-feed") {
  if (href !== "/builder-feed") return href;
  let previous = inMemory;
  try {
    const value = window.sessionStorage.getItem(key);
    if (value !== null) previous = discoveryCycle(value);
  } catch {
    // An SPA navigation can still use the current in-memory number.
  }
  if (previous === null) return href;
  const cycle = nextDiscoveryCycle(previous);
  rememberDiscoverCycle(cycle);
  return href + "?cycle=" + cycle;
}
