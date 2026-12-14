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

export function ReviewLinks({
  canReviewConsent,
  profile = false,
  platformAdmin = false,
}: {
  canReviewConsent: boolean;
  profile?: boolean;
  platformAdmin?: boolean;
}) {
  const [items, setItems] = useState<z.infer<typeof indicators> | null>();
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
  const reportsAllowed = typeof items?.reports === "boolean";
  const consentAllowed =
    items === undefined
      ? canReviewConsent
      : typeof items?.consent === "boolean";
  const consentPending = items?.consent || items?.legacyConsent;
  if (profile) {
    if (!platformAdmin && !reportsAllowed && !consentAllowed) return null;
    const pending = items?.reports || consentPending;
    return (
      <div className={styles.reviewLinks}>
        <Link
          href="/admin"
          prefetch={false}
          data-pending={pending || undefined}
          aria-description={
            pending ? "Reports or consent requests pending review" : undefined
          }
        >
          Mission Control
        </Link>
      </div>
    );
  }
  if (!reportsAllowed && !consentAllowed) return null;
  return (
    <div className={styles.reviewLinks} role="group" aria-label="Review work">
      {reportsAllowed && (
        <Link
          prefetch={false}
          href="/builder-feed/moderation"
          aria-description={
            items?.reports ? "Reports pending review" : undefined
          }
          data-pending={items?.reports || undefined}
        >
          Review reports
        </Link>
      )}
      {consentAllowed && (
        <Link
          prefetch={false}
          href="/builder-feed/guardian-review/on-device?scope=shared"
          aria-description={
            items?.consent ? "Consent requests pending review" : undefined
          }
          data-pending={items?.consent || undefined}
        >
          Review consent requests
        </Link>
      )}
      {items?.legacyConsent && (
        <Link
          prefetch={false}
          href="/builder-feed/guardian-review/on-device"
          aria-description="Older consent requests pending review"
          data-pending
        >
          Review older consent requests
        </Link>
      )}
    </div>
  );
}
