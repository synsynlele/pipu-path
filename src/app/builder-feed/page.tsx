import Link from "next/link";
import { z } from "zod";
import { notFound } from "next/navigation";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { loadBuilderFeed, loadBuilderActivity } from "@/modules/builder-feed/dal";
import { BuilderAvatar, Composer, PostCard, ProfileEditor } from "./screen";
import styles from "./screen.module.css";
import { ActivityBell, ActivityList } from "./activity";
import { Icon } from "./icon";

export const metadata = {
  title: "Builder Feed · PipuPath",
  robots: { index: false, follow: false },
};
export default async function BuilderFeed({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    offset?: string;
    builder?: string;
    mine?: string;
    activity?: string;
    post?: string;
    comment?: string;
  }>;
}) {
  if (!feedEnabled()) notFound();
  const { user } = await getIdentityState();
  if (!user)
    return (
      <main className={styles.empty}>
        <h1>Builder Feed</h1>
        <p>Sign in to access the private pilot.</p>
        <Link href="/login?next=/builder-feed">Sign in</Link>
      </main>
    );
  const query = await searchParams;
  const selected = z.uuid().safeParse(query.builder);
  const activity = query.mine === "1" && query.activity === "1";
  const target = z.uuid().safeParse(query.post).data ?? null;
  const focusComment = target ? z.uuid().safeParse(query.comment).data : undefined;
  const builder =
    query.mine === "1" ? user.id : selected.success ? selected.data : null;
  const following = !builder && query.tab === "following";
  const offset = /^\d{1,3}$/.test(query.offset ?? "")
    ? Math.min(960, Number(query.offset))
    : 0;
  const feed = await loadBuilderFeed(following, target ? 0 : offset, builder, target);
  if (!feed.access)
    return (
      <main className={styles.empty}>
        <h1>Builder Feed</h1>
        <p>This early test is only available to invited adult accounts.</p>
        <Link href="/real-quests">Open Real Quests</Link>
      </main>
    );
  const ownProfile = builder === user.id && !target;
  const notices = ownProfile ? await loadBuilderActivity() : [];
  return (
    <main id="main-content" className={styles.shell}>
      <header className={styles.bar}>
        <p>
          PIPUPATH <span>BUILDER FEED</span>
        </p>
        {target ? <Link className={styles.activityBack} href="/builder-feed?mine=1&activity=1">Back to Activity</Link> : <nav aria-label="Choose a feed">
          <Link
            aria-current={!following && !builder ? "page" : undefined}
            href="/builder-feed"
            prefetch={false}
          >
            Discover
          </Link>
          <Link
            aria-current={following ? "page" : undefined}
            href="/builder-feed?tab=following"
            prefetch={false}
          >
            Following feed
          </Link>
        </nav>}
      </header>
      <section
        className={styles.reels}
        data-feed-scroll
        aria-label={following ? "Following videos" : "Discover videos"}
      >
        {activity ? (
          <ActivityList account={user.id} notices={notices} />
        ) : <>
        {builder && !target && (
          <div className={styles.profile}>
            {ownProfile && <ActivityBell account={user.id} latest={notices?.[0]?.happened} />}
            {feed.profile ? (
              <>
                <BuilderAvatar
                  card={feed.profile}
                  fallback={feed.profile.handle}
                  large
                />
                <h1>{feed.profile.name}</h1>
                <p>@{feed.profile.handle}</p>
                {feed.stats && (
                  <dl className={styles.stats}>
                    <div>
                      <dt>Followers</dt>
                      <dd>{feed.stats.followers}</dd>
                    </div>
                    <div>
                      <dt>Following</dt>
                      <dd>{feed.stats.following}</dd>
                    </div>
                    <div>
                      <dt>Likes received</dt>
                      <dd>{feed.stats.likes}</dd>
                    </div>
                  </dl>
                )}
                {builder === user.id && <ProfileEditor card={feed.profile} />}
                <h2>Posts</h2>
              </>
            ) : (
              <h1>Builder profile unavailable</h1>
            )}
          </div>
        )}
        {feed.posts.map((post) => (
          <PostCard
            key={`${post.id}:${post.following}:${focusComment ?? ""}`}
            post={post}
            mine={post.author === user.id}
            focusComment={focusComment}
          />
        ))}
        {!feed.posts.length && (
          <div className={styles.empty}>
            <h1>
              {following
                ? "Follow builders you want to see again"
                : builder
                  ? "No visible videos yet"
                  : "See what people are building"}
            </h1>
            <p>
              {following
                ? "Tap Follow on a video in Discover. Their next builds will show up here."
                : "Share a first attempt, an improvement, or something ready to use."}
            </p>
            {following && <Link href="/builder-feed">Go to Discover</Link>}
          </div>
        )}
        {feed.more && (
          <Link
            className={styles.more}
            prefetch={false}
            href={`/builder-feed?tab=${following ? "following" : "discover"}&offset=${offset + 8}${builder ? `&builder=${builder}` : ""}`}
          >
            More builds
          </Link>
        )}
        </>}
      </section>
      <footer className={`${styles.bar} ${styles.dock} ${styles.fiveDock}`}>
        <Link
          href="/builder-feed"
          aria-current={!builder ? "page" : undefined}
          prefetch={false}
        >
          <Icon name="feed" />
          <span>Feed</span>
        </Link>
        <Link href="/real-quests" prefetch={false}>
          <Icon name="quests" />
          <span>Quests</span>
        </Link>
        <Composer />
        <Link href="/build/play" prefetch={false}>
          <Icon name="city" />
          <span>City</span>
        </Link>
        <Link
          href="/builder-feed?mine=1"
          aria-current={builder === user.id ? "page" : undefined}
          prefetch={false}
        >
          <Icon name="profile" />
          <span>Profile</span>
        </Link>
      </footer>
    </main>
  );
}
