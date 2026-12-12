import Link from "next/link";
import { z } from "zod";
import { notFound } from "next/navigation";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { loadBuilderFeed } from "@/modules/builder-feed/dal";
import { Composer, PostCard } from "./screen";
import styles from "./screen.module.css";
import { Icon } from "./icon";

export const metadata = {
  title: "Builder Feed · PipuPath",
  robots: { index: false, follow: false },
};
export default async function BuilderFeed({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; offset?: string; builder?: string }>;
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
  const builder = selected.success ? selected.data : null;
  const following = !builder && query.tab === "following";
  const offset = /^\d{1,3}$/.test(query.offset ?? "")
    ? Math.min(960, Number(query.offset))
    : 0;
  const feed = await loadBuilderFeed(following, offset, builder);
  if (!feed.access)
    return (
      <main className={styles.empty}>
        <h1>Builder Feed</h1>
        <p>This early test is only available to invited adult accounts.</p>
        <Link href="/real-quests">Open Real Quests</Link>
      </main>
    );
  return (
    <main id="main-content" className={styles.shell}>
      <header className={styles.bar}>
        <p>
          PIPUPATH <span>BUILDER FEED</span>
        </p>
        <nav aria-label="Choose a feed">
          <Link
            aria-current={!following ? "page" : undefined}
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
        </nav>
      </header>
      <section
        className={styles.reels}
        data-feed-scroll
        aria-label={following ? "Following videos" : "Discover videos"}
      >
        {builder && (
          <div className={styles.empty}>
            <h1>
              {feed.posts[0] ? `@${feed.posts[0].handle}` : "Builder profile"}
            </h1>
            <p>Videos they posted.</p>
            <Link href="/builder-feed">Back to Discover</Link>
          </div>
        )}
        {feed.posts.map((post) => (
          <PostCard
            key={`${post.id}:${post.following}`}
            post={post}
            mine={post.author === user.id}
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
      </section>
      <footer className={`${styles.bar} ${styles.dock}`}>
        <Link href="/builder-feed" aria-current="page" prefetch={false}>
          <Icon name="feed" />
          <span>Feed</span>
        </Link>
        <Composer />
        <Link href="/real-quests" prefetch={false}>
          <Icon name="quests" />
          <span>Quests</span>
        </Link>
        <Link href="/build/play" prefetch={false}>
          <Icon name="city" />
          <span>City</span>
        </Link>
      </footer>
    </main>
  );
}
