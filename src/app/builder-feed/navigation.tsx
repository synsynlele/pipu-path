"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Composer } from "./screen";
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
  profile = false,
  publicAudience = false,
  canUseAdultTools = true,
  canPostProject = false,
}: {
  docked?: boolean;
  profile?: boolean;
  publicAudience?: boolean;
  canUseAdultTools?: boolean;
  canPostProject?: boolean;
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
          <TabLabel>Feed</TabLabel>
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
          <TabLabel>Quests</TabLabel>
        </Link>
        {canPostProject || canUseAdultTools ? (
          <div className={styles.navPost}>
            {canPostProject ? (
              <Link
                className={styles.studentPostButton}
                href="/builder-feed/projects"
                aria-label="Post a project"
              >
                <span aria-hidden="true">+</span>
              </Link>
            ) : (
              <Composer publicAudience={publicAudience} />
            )}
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
        {canUseAdultTools || canPostProject ? (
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
        ) : null}
      </div>
    </nav>
  );
}
