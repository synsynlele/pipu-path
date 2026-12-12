import Link from "next/link";
import { z } from "zod";
import { notFound } from "next/navigation";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { feedEnabled } from "@/modules/builder-feed/contract";
import {
  loadBuilderFeed,
  loadBuilderActivity,
  hasBuilderAccess,
  builderFeedJoinAvailable,
  searchBuilders,
} from "@/modules/builder-feed/dal";
import { BuilderAvatar, PostCard, ProfileEditor, ProfilePosts } from "./screen";
import styles from "./screen.module.css";
import { ActivityBell, ActivityList } from "./activity";
import { BuilderSearch } from "./search";
import { Icon } from "./feed-icon";
import { BrandMark } from "@/components/brand/brand-mark";
import { FeedNavigation } from "./navigation";
import { JoinBuilderFeed } from "./join";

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
    posted?: string;
    author?: string;
    from?: string;
    search?: string;
    q?: string;
    comment?: string;
  }>;
}) {
  if (!feedEnabled()) notFound();
  const { user } = await getIdentityState();
  if (!user)
    return (
      <main
        id="main-content"
        className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-5 px-5 py-12 text-white"
      >
        <BrandMark href="/" inverse />
        <section className="rounded-3xl border border-blue-200/25 bg-[#101d3d] p-6 sm:p-8">
          <h1 className="text-3xl font-extrabold">Builder Feed</h1>
          <p className="mt-3 text-slate-200">
            See what builders are making and get ideas for your own projects.
            Sign in to use Feed when it’s available on your account.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/login?next=/builder-feed"
              className="inline-flex min-h-11 items-center rounded-xl bg-[#ffd987] px-5 font-bold text-[#101d3d]"
              prefetch={false}
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center rounded-xl border border-blue-200/50 px-5 font-semibold text-white"
              prefetch={false}
            >
              Create account
            </Link>
          </div>
        </section>
        <Link
          href="/"
          className="self-start text-sm font-semibold text-[#ffd987]"
          prefetch={false}
        >
          Back to PipuPath
        </Link>
      </main>
    );
  const query = await searchParams;
  const selected = z.uuid().safeParse(query.builder);
  const activity = query.mine === "1" && query.activity === "1";
  const target = z.uuid().safeParse(query.post).data ?? null;
  const focusComment = target
    ? z.uuid().safeParse(query.comment).data
    : undefined;
  const builder =
    query.mine === "1" ? user.id : selected.success ? selected.data : null;
  const postAuthor = target
    ? (z.uuid().safeParse(query.author).data ?? null)
    : null;
  const following = !target && !builder && query.tab === "following";
  const offset = /^\d{1,3}$/.test(query.offset ?? "")
    ? Math.min(960, Number(query.offset))
    : 0;
  const searching = !target && !builder && query.search === "1";
  const posted = z.uuid().safeParse(query.posted).data;
  const ownProfile = builder === user.id && !target;
  const [feed, notices] = await Promise.all([
    activity || searching
      ? hasBuilderAccess().then((access) => ({
          access,
          posts: [],
          profile: null,
          stats: null,
          more: false,
        }))
      : loadBuilderFeed(
          following,
          target ? 0 : offset,
          postAuthor ?? builder,
          target,
        ),
    // Activity independently enforces access, and only runs for the owner.
    ownProfile ? loadBuilderActivity() : [],
  ]);
  if (!feed.access) {
    const joinAvailable = await builderFeedJoinAvailable();
    return (
      <main className={styles.empty}>
        <h1>Builder Feed</h1>
        {joinAvailable ? (
          <JoinBuilderFeed />
        ) : (
          <p>Builder Feed isn’t available on this account yet.</p>
        )}
        <Link href="/real-quests">Open Real Quests</Link>
      </main>
    );
  }
  const term = typeof query.q === "string" ? query.q.trim().slice(0, 64) : "";
  const result =
    searching && term.length >= 2 ? await searchBuilders(term) : null;
  return (
    <main id="main-content" className={styles.shell}>
      <header className={`${styles.bar} ${styles.brandBar}`}>
        <BrandMark href="/builder-feed" inverse className={styles.feedBrand} />
        {target ? (
          <Link
            className={styles.activityBack}
            href={
              query.from === "moderation"
                ? "/builder-feed/moderation"
                : query.from === "search"
                  ? `/builder-feed?search=1&q=${encodeURIComponent(term)}`
                  : query.from === "share"
                    ? "/builder-feed"
                    : postAuthor
                      ? postAuthor === user.id
                        ? "/builder-feed/profile"
                        : `/builder-feed/profile?builder=${postAuthor}`
                      : "/builder-feed/profile?activity=1"
            }
          >
            {query.from === "moderation"
              ? "Back to Reports"
              : query.from === "search"
                ? "Back to Search"
                : query.from === "share"
                  ? "Back to Discover"
                  : postAuthor
                    ? "Back to Profile"
                    : "Back to Activity"}
          </Link>
        ) : builder || searching ? (
          <Link className={styles.activityBack} href="/builder-feed">
            Back to Discover
          </Link>
        ) : (
          <nav aria-label="Choose a feed">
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
            <Link
              href="/builder-feed?search=1"
              prefetch={false}
              aria-label="Search"
            >
              <Icon name="search" />
            </Link>
          </nav>
        )}
      </header>
      <section
        key={`${following}:${offset}`}
        className={builder || searching ? styles.profilePage : styles.reels}
        data-feed-scroll
        aria-label={following ? "Following videos" : "Discover videos"}
      >
        {searching ? (
          <BuilderSearch term={term} result={result} />
        ) : activity ? (
          <ActivityList account={user.id} notices={notices} />
        ) : (
          <>
            {builder && !target ? (
              <div className={styles.profile}>
                {ownProfile && (
                  <ActivityBell
                    account={user.id}
                    latest={notices?.[0]?.happened}
                  />
                )}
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
                    {builder === user.id && (
                      <ProfileEditor card={feed.profile} />
                    )}
                    <h2>{ownProfile ? "My posts" : "Posts"}</h2>
                    <ProfilePosts posts={feed.posts} />
                    {feed.more && (
                      <Link
                        href={`/builder-feed/profile?offset=${offset + 8}${ownProfile ? "" : "&builder=" + builder}`}
                      >
                        More posts
                      </Link>
                    )}
                  </>
                ) : (
                  <h1>Builder profile unavailable</h1>
                )}
              </div>
            ) : (
              <>
                {feed.posts.map((post) => (
                  <PostCard
                    key={`${post.id}:${post.following}:${focusComment ?? ""}`}
                    post={post}
                    mine={post.author === user.id}
                    focusComment={focusComment}
                    advanceOnEnd={!target}
                    jumpToPost={
                      !following &&
                      !target &&
                      offset === 0 &&
                      posted === post.id &&
                      post.author === user.id
                    }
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
                    {following && (
                      <Link href="/builder-feed">Go to Discover</Link>
                    )}
                  </div>
                )}
                {feed.more && (
                  <Link
                    className={styles.more}
                    data-feed-next-page=""
                    prefetch={false}
                    href={`/builder-feed?tab=${following ? "following" : "discover"}&offset=${offset + 8}${builder ? `&builder=${builder}` : ""}`}
                  >
                    More builds
                  </Link>
                )}
              </>
            )}
          </>
        )}
      </section>
      <FeedNavigation profile={builder === user.id} />
    </main>
  );
}
