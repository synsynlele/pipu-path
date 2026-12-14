import { canOperateStudentWork } from "@/modules/builder-feed/student-gallery-operator";
import { Fragment } from "react";
import Link from "next/link";
import { z } from "zod";
import { notFound, redirect } from "next/navigation";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import {
  loadPublicWelcomeClips,
  loadPublicWelcomePage,
  publicWelcomeEnabled,
} from "@/modules/builder-feed/welcome";
import { feedEnabled } from "@/modules/builder-feed/contract";
import {
  discoveryWindow,
  mixDiscoveryCycle,
  discoveryCycle,
  nextDiscoveryCycle,
} from "@/modules/builder-feed/feed-order";
import {
  loadBuilderFeed,
  loadPublicPostingSettings,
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
import { PublicBuilds, PublicReels } from "./public-builds";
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
import { ProjectDrafts } from "./project-drafts";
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
    result?: string;
  }>;
}) {
  if (!feedEnabled()) notFound();
  const { user, profile } = await getIdentityState();
  const query = await searchParams;
  const mix = discoveryWindow(query.mix);
  const cycle = discoveryCycle(query.cycle);
  if (!user) {
    if (query.mine === "1" || query.builder)
      redirect("/login?next=/builder-feed/profile");
    const shared =
      query.from === "share" ? z.uuid().safeParse(query.post).data : undefined;
    const publicBuilds = shared
      ? { clips: await loadPublicWelcomeClips(shared), next: null }
      : ((await loadPublicWelcomePage(undefined, mix, cycle)) ?? {
          clips: await loadPublicWelcomeClips(),
          next: null,
        });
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
    canReviewConsent,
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
    profile?.is_minor ? loadStudentDrafts(ownProfile && !activity) : null,
    searching ? canViewStudentGallery() : false,
    ownProfile && !activity ? canOperateStudentWork() : false,
  ]);
  if (studentTarget && !studentProjects) notFound();
  const [canJoin, welcomeSettings] = await Promise.all([
    !feed.access && (ownProfile || discover)
      ? builderFeedJoinAvailable()
      : false,
    feed.access && publicWelcomeEnabled()
      ? loadPublicPostingSettings(
          feed.posts
            .filter((post) => post.author === user.id)
            .map((post) => post.id),
        )
      : null,
  ]);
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
  const publicTarget =
    target && !feed.posts.length && query.from === "share"
      ? await loadPublicWelcomeClips(target)
      : [];
  const publicPage =
    discover && !feed.access && offset === 0 && !posted
      ? ((await loadPublicWelcomePage(undefined, mix, cycle)) ?? {
          clips: await loadPublicWelcomeClips(),
          next: null,
        })
      : null;
  const publicOnly =
    visiblePosts.length === 0 && visibleStudentIds.length === 0;
  const showPublicBuilds = Boolean(
    publicPage?.clips.length || (publicOnly && publicPage?.next),
  );
  const publicReels = (publicPage?.clips ?? [])
    .filter((clip) => !visiblePosts.some((post) => post.id === clip.id))
    .slice(0, 2);
  const immersive =
    !builder &&
    !searching &&
    !activity &&
    (visiblePosts.length > 0 ||
      visibleStudentIds.length > 0 ||
      showPublicBuilds ||
      publicTarget.length > 0);
  return (
    <main
      id="main-content"
      className={styles.shell}
      data-feed-overlay={immersive || undefined}
    >
      <header className={`${styles.bar} ${styles.brandBar}`}>
        <BrandMark href="/builder-feed" inverse className={styles.feedBrand} />
        {!builder && !target && !studentTarget && !searching && (
          <h1 className="sr-only">Builder Feed</h1>
        )}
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
        <div className={styles.headerActions}>
          <SignOutForm mobile />
        </div>
      </header>
      {!ownProfile || activity ? <FeedTheme /> : null}
      {studentProjects &&
      (query.studentReport === "reported" ||
        query.studentReport === "failed") ? (
        <p role="status" className={styles.feedStatus}>
          {query.studentReport === "reported"
            ? "Report sent. The clip is hidden while it’s reviewed."
            : "Could not report this clip. It may no longer be visible."}
        </p>
      ) : null}
      {publicOnly && publicPage && showPublicBuilds ? (
        <PublicBuilds
          key={`public:${mix}:${cycle}`}
          page={publicPage}
          reels
          mix={mix}
          initialCycle={cycle}
        />
      ) : (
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
                  {ownProfile && feed.access && (
                    <ActivityBell
                      account={user.id}
                      latest={notices?.[0]?.happened}
                    />
                  )}
                  {(feed.profile || ownProfile) && (
                    <>
                      <div className={styles.profileIdentity}>
                        <BuilderAvatar
                          card={feed.profile}
                          fallback={
                            feed.profile?.handle ??
                            profile?.display_name ??
                            profile?.preferred_name ??
                            "Builder"
                          }
                          large
                        />
                        {ownProfile && !activity && <FeedTheme editable />}
                      </div>
                      <h1>
                        {feed.profile?.name ||
                          profile?.display_name ||
                          profile?.preferred_name ||
                          "My profile"}
                      </h1>
                      {(feed.profile?.handle || profile?.username) && (
                        <p>@{feed.profile?.handle || profile?.username}</p>
                      )}
                    </>
                  )}
                  {canReviewConsent && (
                    <Link
                      href="/builder-feed/guardian-review/on-device?scope=shared"
                      className={styles.profileAction}
                      prefetch={false}
                    >
                      Review consent requests
                    </Link>
                  )}
                  {!ownProfile && !feed.profile && (
                    <h1>Builder profile unavailable</h1>
                  )}
                  {feed.profile && (
                    <>
                      {buildCheck === "approved" && (
                        <p>
                          <strong>Build verified</strong>
                        </p>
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
                    </>
                  )}
                  {(ownProfile || feed.profile) && (
                    <>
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
                  )}
                  {ownProfile && canJoin && <JoinBuilderFeed />}
                  {ownProfile && profile?.is_minor && (
                    <Link
                      href="/onboarding/guardian?feed=1"
                      className={styles.profileAction}
                    >
                      Feed permissions
                    </Link>
                  )}
                  {ownProfile && profile?.is_minor && (
                    <ProjectDrafts
                      state={studentDraftAccess}
                      result={query.result}
                    />
                  )}
                </div>
              ) : (
                <>
                  {publicTarget.length > 0 && (
                    <PublicReels clips={publicTarget} />
                  )}
                  {publicReels.length > 0 && (
                    <PublicReels clips={publicReels} />
                  )}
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
                            />
                          ) : null}
                        </Fragment>
                      );
                    },
                  )}
                  {!feed.posts.length &&
                    !studentProjects?.ids.length &&
                    !publicTarget.length && (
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
                            ? feed.access
                              ? "Tap Follow on a video in Discover. Their next builds will show up here."
                              : "Following is currently unavailable for your account."
                            : "Start a real-world Quest or share something you’ve built."}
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
      )}
      <FeedNavigation
        currentDiscoverCycle={discover ? cycle : undefined}
        profile={builder === user.id}
        canUseFeedTools={feed.access}
        canStartSharing={profile?.is_minor === true || canJoin}
        sharingSetupHref={
          profile?.is_minor
            ? "/onboarding/guardian?feed=1"
            : "/builder-feed/profile"
        }
        publicAudience={welcomeSettings?.can_share === true}
      />
    </main>
  );
}
