"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { discoverReturnHref } from "./return-cycle";

export function FreshFeedLink({
  fresh = true,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "onNavigate" | "prefetch"> & {
  fresh?: boolean;
}) {
  const router = useRouter();
  return (
    <Link
      {...props}
      href="/builder-feed"
      prefetch={false}
      onNavigate={(event) => {
        if (!fresh) {
          event.preventDefault();
          return;
        }
        const href = discoverReturnHref();
        if (href === "/builder-feed") return;
        event.preventDefault();
        router.push(href);
      }}
    />
  );
}
