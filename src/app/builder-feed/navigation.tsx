"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Composer } from "./screen";
import { Icon } from "./feed-icon";
import styles from "./screen.module.css";

export function FeedNavigation({
  docked = false,
  profile = false,
}: {
  docked?: boolean;
  profile?: boolean;
}) {
  const path = usePathname();
  const insideProfile = profile || path.startsWith("/builder-feed/profile");
  return (
    <nav
      aria-label="PipuPath navigation"
      className={`${styles.sharedNav} ${docked ? styles.fixedNav : ""}`}
    >
      <div className={styles.navInner}>
        <Link
          href="/builder-feed"
          className="pp-tab-link"
          prefetch={false}
          aria-current={
            path === "/builder-feed" && !insideProfile ? "page" : undefined
          }
        >
          <span className={styles.navIcon}>
            <Icon name="feed" />
          </span>
          Feed
        </Link>
        <Link
          href="/real-quests"
          className="pp-tab-link"
          prefetch={false}
          aria-current={path.startsWith("/real-quests") ? "page" : undefined}
        >
          <span className={styles.navIcon}>
            <Icon name="quests" />
          </span>
          Quests
        </Link>
        <div className={styles.navPost}>
          <Composer />
        </div>
        <Link
          href="/build/play"
          className="pp-tab-link"
          prefetch={false}
          aria-current={path.startsWith("/build/play") ? "page" : undefined}
        >
          <span className={styles.navIcon}>
            <Icon name="city" />
          </span>
          City
        </Link>
        <Link
          href="/builder-feed/profile"
          className="pp-tab-link"
          prefetch={false}
          aria-current={insideProfile ? "page" : undefined}
        >
          <span className={styles.navIcon}>
            <Icon name="profile" />
          </span>
          Profile
        </Link>
      </div>
    </nav>
  );
}
