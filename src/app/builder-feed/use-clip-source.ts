"use client";
import { useCallback, useRef, useState } from "react";

function expiry(src: string): number {
  try {
    const encoded = new URL(src).searchParams.get("token")?.split(".")[1];
    if (!encoded) return Infinity;
    const value: unknown = JSON.parse(
      atob(encoded.replace(/-/g, "+").replace(/_/g, "/")),
    );
    if (
      value &&
      typeof value === "object" &&
      "exp" in value &&
      typeof value.exp === "number"
    )
      return value.exp * 1000;
  } catch {
    // Expiration is an optimization, not an authority check.
  }
  return Infinity;
}

export function useClipSource(
  initial: string | null,
  post: string | undefined,
  author?: string,
) {
  const [replacement, setReplacement] = useState<{
    initial: string | null;
    src: string;
  } | null>(null);
  const last = useRef(0);
  const pending = useRef(false);
  const src =
    replacement && replacement.initial === initial ? replacement.src : initial;
  const stale = useCallback(
    () => !!src && expiry(src) - Date.now() < 10_000,
    [src],
  );
  const refresh = useCallback(async (): Promise<boolean> => {
    if (!post || pending.current || Date.now() - last.current < 15_000)
      return false;
    pending.current = true;
    last.current = Date.now();
    try {
      const query = new URLSearchParams({
        post,
        audience: author ? "signed-in" : "public",
      });
      if (author) query.set("author", author);
      const response = await fetch(`/api/builder-feed/clip-source?${query}`, {
        cache: "no-store",
      });
      if (!response.ok) return false;
      const value: unknown = await response.json();
      if (
        !value ||
        typeof value !== "object" ||
        !("src" in value) ||
        typeof value.src !== "string" ||
        (!value.src.startsWith("https://") && !value.src.startsWith("http://"))
      )
        return false;
      if (value.src === src) return false;
      setReplacement({ initial, src: value.src });
      return true;
    } catch {
      return false;
    } finally {
      pending.current = false;
    }
  }, [post, author, initial, src]);
  return { src, stale, refresh };
}
