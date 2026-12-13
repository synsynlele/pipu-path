import { Fragment } from "react";
import Link from "next/link";
import { z } from "zod";
import { notFound } from "next/navigation";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import {
  loadPublicWelcomeClips,
  loadPublicWelcomePage,
  publicWelcomeEnabled,
} from "@/modules/builder-feed/welcome";
import {
  feedEnabled,
  isStudentSharingAge,
} from "@/modules/builder-feed/contract";
import {
  discoveryWindow,
  mixDiscoveryCycle,
  discoveryCycle,
  nextDiscoveryCycle,
} from "@/modules/builder-feed/feed-order";
import {
  loadBuilderFeed,
  feedClient,
  loadBuilderActivity,
  hasBuilderAccess,
  builderFeedJoinAvailable,
  searchBuilders,
} from "@/modules/builder-feed/dal";
import {
  BuilderAvatar,
  FollowProfile,
  PostCard,
  ProfileEditor,
  ProfilePosts,
} from "./screen";
import styles from "./screen.module.css";
import { FeedTheme } from "./theme";
import { ActivityBell, ActivityList } from "./activity";
import { BuilderSearch } from "./search";
import { Icon } from "./feed-icon";
import { BrandMark } from "@/components/brand/brand-mark";
import { SignOutForm } from "@/components/navigation/sign-out-form";
import { PublicBuilds } from "./public-builds";
import { FreshFeedLink } from "./fresh-feed-link";
import { FeedContinuation } from "./feed-continuation";
import { FeedNavigation } from "./navigation";
import { JoinBuilderFeed } from "./join";
import {
  canFocusStudentProject,
  canViewStudentGallery,
  findStudentGallery,
  searchStudentProjects,
} from "@/modules/builder-feed/student-gallery";
import { StudentProjectCard } from "./student-project-card";
import { loadStudentDrafts } from "@/modules/builder-feed/student-drafts";

import { getAdultBuildCheck } from "@/modules/builder-feed/adult-build-check";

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
    mix?: string;
    cycle?: string;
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
    studentReport?: string;
    student?: string;
  }>;
}) {
  if (!feedEnabled()) notFound();
  const { user, profile } = await getIdentityState();
  const query = await searchParams;
  const mix = discoveryWindow(query.mix);
  const cycle = discoveryCycle(query.cycle);
  if (!user) {
    const publicBuilds = (await loadPublicWelcomePage(
      undefined,
      mix,
      cycle,
    )) ?? {
      clips: await loadPublicWelcomeClips(),
      next: null,
    };
    return (
      <main
        id="main-content"
        className={`${styles.shell} ${styles.guestShell}`}
        data-feed-overlay={publicBuilds.clips.length > 0 || undefined}
      >
        <header className={`${styles.bar} ${styles.brandBar}`}>
          <BrandMark href={null} inverse className={styles.feedBrand} />
          <h1 className={styles.guestHeading}>Builder Feed</h1>
        </header>
        <FeedTheme />
        <PublicBuilds
          page={publicBuilds}
          reels
          mix={mix}
          initialCycle={cycle}
        />
        <footer className={styles.guestActions} aria-label="Join PipuPath">
          <Link href="/login?next=/builder-feed" prefetch={false}>
            Sign in
          </Link>
          <Link href="/signup" prefetch={false}>
            Create account
          </Link>
        </footer>
      </main>
    );
  }
  const selected = z.uuid().safeParse(query.builder);
  const activity =
    !query.student && query.mine === "1" && query.activity === "1";
  const studentTarget = z.uuid().safeParse(query.student).data ?? null;
  const target = studentTarget
    ? null
    : (z.uuid().safeParse(query.post).data ?? null);
  const focusComment = target
    ? z.uuid().safeParse(query.comment).data
    : undefined;
  const builder = studentTarget
    ? null
    : query.mine === "1"
      ? user.id
      : selected.success
        ? selected.data
        : null;
  const postAuthor = target
    ? (z.uuid().safeParse(query.author).data ?? null)
    : null;
  const following =
    !studentTarget && !target && !builder && query.tab === "following";
  const offset = /^\d{1,3}$/.test(query.offset ?? "")
    ? Math.min(960, Number(query.offset))
    : 0;
  const searching =
    !studentTarget && !target && !builder && query.search === "1";
  const posted = z.uuid().safeParse(query.posted).data;
  const ownProfile = builder === user.id && !target;
  const adultBuildCheck =
    builder && !target && !activity && profile?.is_minor === false
      ? getAdultBuildCheck(builder)
      : null;
  const discover =
    !following &&
    !target &&
    !studentTarget &&
    !builder &&
    !searching &&
    !activity;
  const [
    feed,
    notices,
    studentProjects,
    studentDraftAccess,
    studentSearchAccess,
  ] = await Promise.all([
    activity || searching || studentTarget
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
    studentTarget
      ? canFocusStudentProject(studentTarget).then((allowed) =>
          allowed ? { ids: [studentTarget], more: false } : null,
        )
      : discover
        ? findStudentGallery(offset)
        : null,
    profile?.is_minor ? loadStudentDrafts(false) : null,
    searching ? canViewStudentGallery() : false,
  ]);
  if (studentTarget && !studentProjects) notFound();
  if (
    !feed.access &&
    !studentProjects &&
    !studentDraftAccess?.allowed &&
    !studentSearchAccess
  ) {
    if (!profile?.is_minor && (await builderFeedJoinAvailable())) {
      return (
        <main id="main-content" className={styles.acknowledgment}>
          <h1>Builder Feed acknowledgment</h1>
          <JoinBuilderFeed />
        </main>
      );
    }
    const welcome = await loadPublicWelcomePage(undefined, mix, cycle);
    const publicBuilds = welcome ?? {
      clips: await loadPublicWelcomeClips(),
      next: null,
    };
    return (
      <main
        id="main-content"
        className={styles.shell}
        data-feed-overlay={publicBuilds.clips.length > 0 || undefined}
        data-feed-watch-only="true"
      >
        <header className={`${styles.bar} ${styles.brandBar}`}>
          <BrandMark
            href="/builder-feed"
            inverse
            className={styles.feedBrand}
          />
          <h1 className="sr-only">Builder Feed</h1>
          <div className={styles.headerActions}>
            <SignOutForm mobile />
          </div>
          <div className={styles.watchNotice}>
            <p>You’re watching public builds.</p>
          </div>
        </header>
        <FeedTheme />
        <PublicBuilds
          page={publicBuilds}
          reels
          mix={mix}
          initialCycle={cycle}
        />
        <FeedNavigation
          canUseAdultTools={false}
          canStartSharing={
            profile?.is_minor === true && isStudentSharingAge(profile.age_band)
          }
          canManageProjects={studentDraftAccess?.has_saved}
        />
      </main>
    );
  }
  const studentPublicFeed =
    !target &&
    !builder &&
    !searching &&
    !activity &&
    !studentTarget &&
    profile?.is_minor === true &&
    publicWelcomeEnabled();
  if (studentPublicFeed && query.tab === "public") {
    const publicBuilds = (await loadPublicWelcomePage(
      undefined,
      mix,
      cycle,
    )) ?? {
      clips: await loadPublicWelcomeClips(),
      next: null,
    };
    return (
      <main
        id="main-content"
        className={styles.shell}
        data-feed-overlay={publicBuilds.clips.length > 0 || undefined}
      >
        <header className={`${styles.bar} ${styles.brandBar}`}>
          <BrandMark
            href="/builder-feed"
            inverse
            className={styles.feedBrand}
          />
          <h1 className="sr-only">Public builds</h1>
          <nav aria-label="Choose a feed">
            <FreshFeedLink fresh>Discover</FreshFeedLink>
            <Link href="/builder-feed?tab=public" aria-current="page">
              Public builds
            </Link>
          </nav>
          <div className={styles.headerActions}>
            <SignOutForm mobile />
          </div>
        </header>
        <FeedTheme />
        <PublicBuilds
          page={publicBuilds}
          reels
          mix={mix}
          initialCycle={cycle}
        />
        <FeedNavigation
          canUseAdultTools={false}
          canStartSharing={isStudentSharingAge(profile.age_band)}
          canPostProject={studentDraftAccess?.quick_clips_allowed}
          canShareProject={studentDraftAccess?.gallery_allowed}
          canManageProjects={studentDraftAccess?.allowed}
        />
      </main>
    );
  }
  let welcomeSettings: { can_share: boolean; posts: string[] } | null = null;
  const ownPostIds = feed.posts
    .filter((post) => post.author === user.id)
    .map((post) => post.id);
  if (publicWelcomeEnabled() && ownPostIds.length) {
    const { rpc } = await feedClient();
    const result = await rpc("builder_feed_my_welcome_settings", {
      p_posts: ownPostIds,
    });
    const settings = z
      .object({ can_share: z.boolean(), posts: z.array(z.uuid()) })
      .safeParse(result.data);
    if (!result.error && settings.success) welcomeSettings = settings.data;
  }
  // Preserve explicit navigation and the newly posted card's jump target.
  const orderDiscovery = discover && !(offset === 0 && posted);
  const visiblePosts = orderDiscovery
    ? mixDiscoveryCycle(feed.posts, user.id + ":" + mix, cycle, (post) => ({
        id: post.id,
        creator: post.author,
      }))
    : feed.posts;
  const buildCheck = await adultBuildCheck;
  const visibleStudentIds =
    orderDiscovery && studentProjects
      ? mixDiscoveryCycle(
          studentProjects.ids,
          user.id + ":student:" + mix,
          cycle,
          (id) => ({ id }),
        )
      : (studentProjects?.ids ?? []);
  const more = (feed.more || studentProjects?.more) && offset < 960;
  const mayCycle =
    discover &&
    (visiblePosts.length + visibleStudentIds.length > 1 ||
      (offset > 0 && visiblePosts.length + visibleStudentIds.length > 0));
  const mixParams = `&mix=${mix}${cycle > 0 ? `&cycle=${cycle}` : ""}`;
  const discoveryNext =
    discover && more
      ? `/builder-feed?tab=discover&offset=${offset + 8}${mixParams}`
      : mayCycle
        ? `/builder-feed?tab=discover&mix=${mix}&cycle=${nextDiscoveryCycle(cycle)}`
        : null;
  const term = typeof query.q === "string" ? query.q.trim().slice(0, 64) : "";
  const [result, studentResults] = await Promise.all([
    searching && feed.access && term.length >= 2 ? searchBuilders(term) : null,
    searching && studentSearchAccess ? searchStudentProjects(term) : null,
  ]);
  const immersive =
    !builder &&
    !searching &&
    !activity &&
    (visiblePosts.length > 0 || visibleStudentIds.length > 0);
  return (
    <main
      id="main-content"
      className={styles.shell}
      data-feed-overlay={immersive || undefined}
    >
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
        ) : builder || searching || studentTarget ? (
          <Link className={styles.activityBack} href="/builder-feed">
            Back to Discover
          </Link>
        ) : (
          <nav aria-label="Choose a feed">
            <FreshFeedLink
              fresh={following}
              aria-current={!following && !builder ? "page" : undefined}
            >
              Discover
            </FreshFeedLink>
            {studentPublicFeed && (
              <Link href="/builder-feed?tab=public" prefetch={false}>
                Public builds
              </Link>
            )}
            {feed.access && (
              <>
                <Link
                  aria-current={following ? "page" : undefined}
                  href="/builder-feed?tab=following"
                  prefetch={false}
                >
                  Following feed
                </Link>
              </>
            )}
            {feed.access || studentProjects ? (
              <Link
                href="/builder-feed?search=1"
                prefetch={false}
                aria-label="Search"
              >
                <Icon name="search" />
              </Link>
            ) : null}
          </nav>
        )}
        <div className={styles.headerActions}>
          <SignOutForm mobile />
        </div>
      </header>
      {!ownProfile || activity || !feed.profile ? <FeedTheme /> : null}
      {studentProjects &&
      (query.studentReport === "reported" ||
        query.studentReport === "failed") ? (
        <p role="status" className={styles.feedStatus}>
          {query.studentReport === "reported"
            ? "Report sent. The clip is hidden while it’s reviewed."
            : "Could not report this clip. It may no longer be visible."}
        </p>
      ) : null}
      <section
        key={`${following}:${offset}:${cycle}`}
        className={builder || searching ? styles.profilePage : styles.reels}
        data-feed-scroll
        aria-label={following ? "Following videos" : "Discover videos"}
      >
        {searching ? (
          <BuilderSearch
            term={term}
            result={result}
            studentResults={studentResults}
            adultSearch={feed.access}
          />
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
                    <div className={styles.profileIdentity}>
                      <BuilderAvatar
                        card={feed.profile}
                        fallback={feed.profile.handle}
                        large
                      />
                      {ownProfile && <FeedTheme editable />}
                    </div>
                    <h1>{feed.profile.name}</h1>
                    <p>@{feed.profile.handle}</p>
                    {buildCheck === "approved" && (
                      <p>
                        <strong>Build verified</strong>
                      </p>
                    )}
                    {ownProfile &&
                      feed.access &&
                      profile?.is_minor === false && (
                        <nav
                          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2"
                          aria-label="Builder community"
                        >
                          <Link
                            href="/builder-feed/build-check"
                            className="font-semibold underline"
                          >
                            Show a real build
                          </Link>
                          <Link
                            href="/builder-feed/participant"
                            className="font-semibold underline"
                          >
                            Request access to student projects
                          </Link>
                        </nav>
                      )}
                    {feed.stats?.bio && (
                      <p className={styles.profileBio}>{feed.stats.bio}</p>
                    )}
                    {!ownProfile &&
                      feed.stats?.viewer_follows !== undefined && (
                        <FollowProfile
                          key={builder + ":" + feed.stats.viewer_follows}
                          builder={builder}
                          following={feed.stats.viewer_follows}
                        />
                      )}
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
                      <ProfileEditor
                        card={feed.profile}
                        bio={feed.stats?.bio ?? ""}
                      />
                    )}
                    <h2>{ownProfile ? "My posts" : "Posts"}</h2>
                    <ProfilePosts posts={feed.posts} showViews={ownProfile} />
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
                {Array.from(
                  {
                    length: Math.max(
                      visiblePosts.length,
                      visibleStudentIds.length,
                    ),
                  },
                  (_, index) => {
                    const post = visiblePosts[index];
                    const project = visibleStudentIds[index];
                    return (
                      <Fragment key={post?.id ?? project}>
                        {orderDiscovery && cycle % 2 === 1 && project ? (
                          <StudentProjectCard
                            id={project}
                            feedPlayback={!studentTarget}
                            overlay={immersive}
                          />
                        ) : null}
                        {post ? (
                          <PostCard
                            key={`${post.id}:${post.following}:${focusComment ?? ""}`}
                            post={post}
                            mine={post.author === user.id}
                            publicWelcome={
                              post.author === user.id &&
                              welcomeSettings &&
                              (welcomeSettings.can_share ||
                                welcomeSettings.posts.includes(post.id))
                                ? welcomeSettings.posts.includes(post.id)
                                : undefined
                            }
                            focusComment={focusComment}
                            feedPlayback={!target}
                            jumpToPost={
                              !following &&
                              !target &&
                              offset === 0 &&
                              posted === post.id &&
                              post.author === user.id
                            }
                          />
                        ) : null}
                        {(!orderDiscovery || cycle % 2 === 0) && project ? (
                          <StudentProjectCard
                            id={project}
                            feedPlayback={!studentTarget}
                            overlay={immersive}
                          />
                        ) : null}
                      </Fragment>
                    );
                  },
                )}
                {!feed.posts.length && !studentProjects?.ids.length && (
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
                {discoveryNext ? (
                  <FeedContinuation href={discoveryNext} />
                ) : !discover && more ? (
                  <Link
                    className={styles.more}
                    data-feed-next-page=""
                    prefetch={false}
                    href={`/builder-feed?tab=following&offset=${offset + 8}`}
                  >
                    More builds
                  </Link>
                ) : null}
              </>
            )}
          </>
        )}
      </section>
      <FeedNavigation
        currentDiscoverCycle={discover ? cycle : undefined}
        profile={builder === user.id}
        canUseAdultTools={feed.access}
        canStartSharing={
          profile?.is_minor === true && isStudentSharingAge(profile.age_band)
        }
        canPostProject={studentDraftAccess?.quick_clips_allowed}
        canShareProject={studentDraftAccess?.gallery_allowed}
        canManageProjects={studentDraftAccess?.allowed}
        publicAudience={publicWelcomeEnabled()}
      />
    </main>
  );
}
