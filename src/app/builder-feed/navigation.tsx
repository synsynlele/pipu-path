"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect } from "react";
import { FreshFeedLink } from "./fresh-feed-link";
import { rememberDiscoverCycle } from "./return-cycle";
import { usePathname } from "next/navigation";
import { Composer } from "./composer";
import { Icon } from "./feed-icon";
import styles from "./screen.module.css";

function TabLabel({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  return (
    <span className={styles.tabLabel}>
      {children}
      {pending && <span className={styles.tabPending} aria-hidden="true" />}
    </span>
  );
}

export function FeedNavigation({
  docked = false,
  currentDiscoverCycle,
  profile = false,
  publicAudience = false,
  canUseAdultTools = true,
  canPostProject = false,
  canStartSharing = false,
  canShareProject = false,
}: {
  docked?: boolean;
  currentDiscoverCycle?: number;
  profile?: boolean;
  publicAudience?: boolean;
  canUseAdultTools?: boolean;
  canPostProject?: boolean;
  canStartSharing?: boolean;
  canShareProject?: boolean;
}) {
  const path = usePathname();
  useEffect(() => {
    if (currentDiscoverCycle !== undefined)
      rememberDiscoverCycle(currentDiscoverCycle);
  }, [currentDiscoverCycle]);
  const insideProfile = profile || path.startsWith("/builder-feed/profile");
  return (
    <nav
      aria-label="PipuPath navigation"
      className={`${styles.sharedNav} ${docked ? styles.fixedNav : ""}`}
    >
      <div className={styles.navInner}>
        <FreshFeedLink
          fresh={currentDiscoverCycle === undefined}
          className="pp-tab-link"
          aria-current={
            path === "/builder-feed" && !insideProfile ? "page" : undefined
          }
        >
          <span className={styles.navIcon}>
            <Icon name="feed" />
          </span>
          <TabLabel>Feed</TabLabel>
        </FreshFeedLink>
        <Link
          href="/real-quests"
          className="pp-tab-link"
          prefetch={false}
          aria-current={path.startsWith("/real-quests") ? "page" : undefined}
        >
          <span className={styles.navIcon}>
            <Icon name="quests" />
          </span>
          <TabLabel>Quests</TabLabel>
        </Link>
        <div className={styles.navPost}>
          <Composer
            publicAudience={publicAudience}
            studentProject={
              canPostProject ? { canShare: canShareProject } : undefined
            }
            permissionRequired={!canPostProject && !canUseAdultTools}
            canStartSharing={canStartSharing}
          />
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
          <TabLabel>City</TabLabel>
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
          <TabLabel>Profile</TabLabel>
        </Link>
      </div>
    </nav>
  );
}
