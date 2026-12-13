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
  canManageProjects = false,
}: {
  docked?: boolean;
  currentDiscoverCycle?: number;
  profile?: boolean;
  publicAudience?: boolean;
  canUseAdultTools?: boolean;
  canPostProject?: boolean;
  canStartSharing?: boolean;
  canShareProject?: boolean;
  canManageProjects?: boolean;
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
      <div
        className={`${styles.navInner} ${canPostProject || canUseAdultTools || canStartSharing || canManageProjects ? "" : styles.navReadOnly}`}
      >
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
        {canPostProject || canUseAdultTools ? (
          <div className={styles.navPost}>
            {canPostProject ? (
              <Composer studentProject={{ canShare: canShareProject }} />
            ) : (
              <Composer publicAudience={publicAudience} />
            )}
          </div>
        ) : canManageProjects || canStartSharing ? (
          <div className={styles.navPost}>
            <Link
              href={
                canManageProjects
                  ? "/builder-feed/projects"
                  : "/builder-feed/student-access"
              }
              prefetch={false}
              className={styles.centerPost}
              aria-label={
                canManageProjects
                  ? "Open my project workshop"
                  : "Set up project sharing"
              }
            >
              <span aria-hidden="true" className={styles.buildMark}>
                ⚒️
              </span>
            </Link>
          </div>
        ) : null}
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
        {canUseAdultTools || canManageProjects ? (
          <Link
            href={
              canUseAdultTools
                ? "/builder-feed/profile"
                : "/builder-feed/projects"
            }
            className="pp-tab-link"
            prefetch={false}
            aria-current={insideProfile ? "page" : undefined}
          >
            <span className={styles.navIcon}>
              <Icon name="profile" />
            </span>
            <TabLabel>{canUseAdultTools ? "Profile" : "My projects"}</TabLabel>
          </Link>
        ) : (
          <Link
            href="/you"
            className="pp-tab-link"
            prefetch={false}
            aria-current={path === "/you" ? "page" : undefined}
          >
            <span className={styles.navIcon}>
              <Icon name="profile" />
            </span>
            <TabLabel>You</TabLabel>
          </Link>
        )}
      </div>
    </nav>
  );
}
