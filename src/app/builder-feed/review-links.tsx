"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { z } from "zod";
import styles from "./screen.module.css";

const indicators = z.object({
  reports: z.boolean().nullable(),
  consent: z.boolean().nullable(),
  legacyConsent: z.boolean().nullable(),
});

export function ReviewLinks() {
  const [items, setItems] = useState<z.infer<typeof indicators> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending = false;
    let reviewing = false;
    async function refresh() {
      if (pending || document.hidden || controller.signal.aborted) return;
      clearTimeout(timer);
      pending = true;
      try {
        const response = await fetch("/api/builder-feed/review-indicators", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok || controller.signal.aborted) return;
        const data = indicators.safeParse(await response.json());
        if (controller.signal.aborted) return;
        reviewing = data.success;
        setItems(data.success ? data.data : null);
      } catch {
        // Keep the last known indicators during a brief connection failure.
      } finally {
        pending = false;
        if (reviewing && !controller.signal.aborted)
          timer = setTimeout(refresh, 60_000);
      }
    }
    function resume() {
      if (!document.hidden) void refresh();
    }
    void refresh();
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  if (!items) return null;
  const consentPending = items.consent || items.legacyConsent;
  return (
    <div className={styles.reviewLinks} role="group" aria-label="Review work">
      {items.reports !== null && (
        <Link
          prefetch={false}
          href="/builder-feed/moderation"
          aria-label={
            items.reports ? "Reports pending review" : "Review reports"
          }
          data-pending={items.reports || undefined}
        >
          Reports
        </Link>
      )}
      {items.consent !== null && (
        <Link
          prefetch={false}
          href={
            items.legacyConsent && !items.consent
              ? "/builder-feed/guardian-review/on-device"
              : "/builder-feed/guardian-review/on-device?scope=shared"
          }
          aria-label={
            consentPending
              ? "Consent requests pending review"
              : "Open consent review"
          }
          data-pending={consentPending || undefined}
        >
          Consent
        </Link>
      )}
    </div>
  );
}
