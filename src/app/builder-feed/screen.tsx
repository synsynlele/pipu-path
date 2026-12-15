"use client";

import { useClipSource } from "./use-clip-source";
import { finishReel, moveReel, nextPlayableReel } from "./advance-reel";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  changeFeed,
  changePublicWelcome,
  changeComment,
  readComments,
  readEngagement,
  saveFeedProfile,
  followFeedProfile,
} from "@/modules/builder-feed/actions";
import {
  avatarBucket,
  type FeedPost,
  type FeedCard,
  type FeedComment,
  type FeedEngagement,
} from "@/modules/builder-feed/contract";
import styles from "./screen.module.css";
import { Icon } from "./feed-icon";

// One choice for the current feed session; a fresh page always starts muted.
let feedMuted = true;
const soundListeners = new Set<() => void>();
const getFeedMuted = () => feedMuted;
const getInitialMuted = () => true;
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const prefersReducedMotion = () =>
  window.matchMedia?.(reducedMotionQuery)?.matches ?? false;
// A visitor can explicitly enable playback for this Feed visit.
let autoplayOptIn = false;
const autoplayAllowed = () => autoplayOptIn || !prefersReducedMotion();
function subscribeToFeedSound(listener: () => void) {
  soundListeners.add(listener);
  return () => {
    soundListeners.delete(listener);
  };
}

export function PostCard({
  post,
  mine,
  publicWelcome,
  focusComment,
  feedPlayback = false,
  jumpToPost = false,
  audience,
  reportForm,
}: {
  post: Pick<FeedPost, "id" | "title"> &
    Partial<Omit<FeedPost, "id" | "title">> & {
      viewed?: boolean;
      src: string | null;
      poster?: string;
      card?: FeedCard | null;
    };
  mine: boolean;
  publicWelcome?: boolean;
  focusComment?: string;
  feedPlayback?: boolean;
  jumpToPost?: boolean;
  audience?: "public" | "project";
  reportForm?: React.ReactNode;
}) {
  const router = useRouter();
  // Server updates can sign the same clip again. Keep the loaded media URL for
  // this mounted reel and let the existing source recovery renew it if needed.
  const [initialSource] = useState(post.src);
  const { src, stale, refresh } = useClipSource(
    post.src ? (initialSource ?? post.src) : null,
    audience === "project" ? undefined : post.id,
    post.author,
  );
  const ref = useRef<HTMLVideoElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const counted = useRef(false);
  const visibleClip = useRef(false);
  const reelMenu = useRef<HTMLDetailsElement>(null);
  const commentDialog = useRef<HTMLDialogElement>(null);
  const engagementDialog = useRef<HTMLDialogElement>(null);
  const [engagementOpen, setEngagementOpen] = useState(false);
  const userPaused = useRef(false);
  const userStarted = useRef(false);
  const [offerAutoplay, setOfferAutoplay] = useState(false);
  const [portraitVideo, setPortraitVideo] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [readySource, setReadySource] = useState<string | null>(null);
  const [buffering, setBuffering] = useState(false);
  const isMuted = useSyncExternalStore(
    subscribeToFeedSound,
    getFeedMuted,
    getInitialMuted,
  );
  const [liked, setLiked] = useState(post.liked ?? false);
  const [following, setFollowing] = useState(post.following);
  const [reposted, setReposted] = useState(post.reposted);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentAdjustment, setCommentAdjustment] = useState({
    base: post.comment_count,
    delta: 0,
  });
  const commentCount =
    post.comment_count === undefined
      ? undefined
      : Math.max(
          0,
          post.comment_count +
            (commentAdjustment.base === post.comment_count
              ? commentAdjustment.delta
              : 0),
        );
  const [onWelcome, setOnWelcome] = useState(publicWelcome === true);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [report, setReport] = useState(false);
  useEffect(() => {
    if (!jumpToPost) return;
    const frame = requestAnimationFrame(() =>
      articleRef.current?.scrollIntoView({
        block: "start",
        behavior: "instant",
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [jumpToPost]);
  useEffect(() => {
    if (focusComment && commentDialog.current && !commentDialog.current.open) {
      commentDialog.current.showModal();
    }
  }, [focusComment]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const card = el.closest("article") ?? el;
    const scrollRoot = el.closest("[data-feed-scroll]");
    const motion = window.matchMedia?.(reducedMotionQuery);
    el.defaultMuted = true;
    let visible = false;
    let pending = false;
    let disposed = false;
    let warmed: HTMLVideoElement | null = null;
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    function warmNext() {
      // Warm one clip only after the current reel has enough data to play.
      const next =
        feedPlayback &&
        visible &&
        !document.hidden &&
        autoplayAllowed() &&
        !connection?.saveData &&
        (el?.readyState ?? 0) >= HTMLMediaElement.HAVE_CURRENT_DATA
          ? (nextPlayableReel(card)?.querySelector("video") ?? null)
          : null;
      if (next === warmed) return;
      if (warmed) warmed.preload = "none";
      warmed = next;
      if (warmed) warmed.preload = "auto";
    }
    function sync() {
      if (!el || disposed) return;
      warmNext();
      const shouldPlay =
        visible &&
        !document.hidden &&
        !userPaused.current &&
        (autoplayAllowed() || userStarted.current) &&
        !document.querySelector("dialog[data-feed-composer]:modal");
      el.autoplay = shouldPlay && autoplayAllowed();
      if (!shouldPlay) {
        el.pause();
        return;
      }
      if (pending || !el.paused || el.ended) return;
      if (el.error || stale()) {
        void refresh().then((ok) => {
          if (!ok && el.error && !disposed) setPlaybackBlocked(true);
        });
        return;
      }
      pending = true;
      el.muted = getFeedMuted();
      void el
        .play()
        .catch(async (error: unknown) => {
          if (
            disposed ||
            !visible ||
            userPaused.current ||
            !(error instanceof DOMException) ||
            error.name !== "NotAllowedError"
          )
            return;
          if (!el.muted && !document.hidden && autoplayAllowed()) {
            // Desktop browsers can require a new gesture for audible playback.
            el.muted = true;
            feedMuted = true;
            soundListeners.forEach((listener) => listener());
            try {
              await el.play();
              return;
            } catch {
              // Leave the explicit play control available.
            }
          }
          if (!disposed && visible) setPlaybackBlocked(true);
        })
        .finally(() => {
          pending = false;
        });
    }
    function measure() {
      if (!el) return;
      const box = card.getBoundingClientRect();
      const frame = scrollRoot?.getBoundingClientRect();
      const top = Math.max(frame?.top ?? 0, 0);
      const bottom = Math.min(
        frame?.bottom ?? window.innerHeight,
        window.innerHeight,
      );
      const onScreen = Math.max(
        0,
        Math.min(box.bottom, bottom) - Math.max(box.top, top),
      );
      const visibleHeight = Math.min(box.height, bottom - top);
      const interacting =
        commentDialog.current?.open || engagementDialog.current?.open;
      visible =
        (interacting && visibleClip.current) ||
        (visibleHeight > 0 && onScreen / visibleHeight >= 0.75);
      if (
        !visible &&
        visibleClip.current &&
        !document.hidden &&
        feedPlayback &&
        el.readyState > 0
      ) {
        el.currentTime = 0;
        userPaused.current = false;
        userStarted.current = false;
      }
      visibleClip.current = visible;
      sync();
    }
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(measure, {
            root: scrollRoot,
            threshold: [0, 0.75, 1],
          });
    observer?.observe(card);
    function updateAutoplay() {
      setOfferAutoplay(feedPlayback && !autoplayAllowed());
      measure();
    }
    const frame = requestAnimationFrame(updateAutoplay);
    motion?.addEventListener?.("change", updateAutoplay);
    window.addEventListener("builder-feed-autoplay", updateAutoplay);
    scrollRoot?.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("pageshow", measure);
    window.addEventListener("focus", measure);
    window.addEventListener("resize", measure);
    window.addEventListener("builder-capture-change", measure);
    document.addEventListener("visibilitychange", measure);
    el.addEventListener("canplay", sync);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      motion?.removeEventListener?.("change", updateAutoplay);
      window.removeEventListener("builder-feed-autoplay", updateAutoplay);
      scrollRoot?.removeEventListener("scroll", measure);
      window.removeEventListener("pageshow", measure);
      window.removeEventListener("focus", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("builder-capture-change", measure);
      document.removeEventListener("visibilitychange", measure);
      el.removeEventListener("canplay", sync);
      if (warmed) warmed.preload = "none";
      el.autoplay = false;
      el.pause();
    };
  }, [src, stale, refresh, feedPlayback]);
  function togglePlay() {
    const el = ref.current;
    if (!el) return;
    if (el.paused) {
      userPaused.current = false;
      userStarted.current = true;
      setMessage("");
      el.muted = getFeedMuted();
      if (el.error || stale())
        void refresh().then((ok) => {
          if (!ok) setPlaybackBlocked(true);
        });
      else
        void el.play().catch(() => {
          userStarted.current = false;
          setMessage("Couldn’t play this clip. Try again.");
        });
    } else {
      userPaused.current = true;
      el.autoplay = false;
      el.pause();
    }
  }
  function toggleSound() {
    const el = ref.current;
    if (!el) return;
    feedMuted = !getFeedMuted();
    el.muted = feedMuted;
    soundListeners.forEach((listener) => listener());
  }
  function finish(video: HTMLVideoElement) {
    setPlaying(false);
    if (
      !feedPlayback ||
      !visibleClip.current ||
      document.hidden ||
      userPaused.current ||
      !autoplayAllowed()
    )
      return;
    if (
      reelMenu.current?.open ||
      commentDialog.current?.open ||
      engagementDialog.current?.open
    ) {
      video.currentTime = 0;
      void video.play().catch(() => undefined);
      return;
    }
    if (!document.querySelector("dialog:modal")) finishReel(video);
  }
  async function shareOwnVideo() {
    const url = new URL("/builder-feed", window.location.origin);
    url.searchParams.set("post", post.id);
    if (post.author) url.searchParams.set("author", post.author);
    url.searchParams.set("from", "share");
    try {
      if (navigator.share) {
        try {
          await navigator.share({ title: post.title, url: url.href });
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError")
            return;
        }
      }
      await navigator.clipboard.writeText(url.href);
      setMessage("Video link copied. Only people with access can open it.");
    } catch {
      setMessage("Couldn’t share this video. Try again.");
    }
  }
  async function change(
    kind: "follow" | "like" | "report" | "block" | "remove" | "repost",
    reason?: "private_info" | "harassment" | "unsafe" | "other",
  ) {
    if (busy || audience) return;
    const enabled =
      kind === "like"
        ? !liked
        : kind === "follow"
          ? !following
          : kind === "repost"
            ? !reposted
            : true;
    setBusy(true);
    setMessage("");
    try {
      if (!(await changeFeed({ id: post.id, kind, enabled, reason })))
        throw Error();
      if (kind === "like") setLiked(enabled);
      if (kind === "repost") setReposted(enabled);
      if (kind === "follow") setFollowing(enabled);
      if (kind === "report") {
        setHidden(true);
        setMessage("Reported and hidden from your feed.");
      }
      if (kind === "block" || kind === "remove") {
        setHidden(true);
        router.refresh();
      }
    } catch {
      setMessage("Couldn’t save that change. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  if (hidden)
    return message ? (
      <p role="status" className={styles.notice}>
        {message}
      </p>
    ) : null;
  return (
    <article
      ref={articleRef}
      className={styles.reel}
      tabIndex={feedPlayback ? -1 : undefined}
      onClick={(event) => {
        const target = event.target;
        if (
          !post.src ||
          event.defaultPrevented ||
          !(target instanceof Element) ||
          !event.currentTarget.contains(target) ||
          target.closest(
            "a, button, input, select, textarea, label, summary, dialog, svg, [role=button], [contenteditable]",
          )
        )
          return;
        togglePlay();
      }}
      onKeyDown={
        feedPlayback
          ? (event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              if (
                moveReel(
                  event.currentTarget,
                  event.key === "ArrowDown" ? "next" : "previous",
                  true,
                )
              )
                event.preventDefault();
            }
          : undefined
      }
      data-playable={post.src ? "" : undefined}
      data-clip-id={post.id}
      aria-label={audience === "project" ? "Project clip" : post.title}
    >
      <div className={styles.media}>
        {post.src ? (
          <video
            ref={ref}
            src={src ?? undefined}
            onError={() => {
              if (
                !document.hidden &&
                visibleClip.current &&
                !userPaused.current
              )
                void refresh().then((ok) => {
                  if (!ok) setPlaybackBlocked(true);
                });
            }}
            aria-label={audience === "project" ? "Project video" : post.title}
            poster={post.poster}
            data-portrait-video={portraitVideo || undefined}
            onLoadedMetadata={(event) => {
              const video = event.currentTarget;
              setPortraitVideo(video.videoHeight > video.videoWidth);
            }}
            muted={isMuted}
            playsInline
            onEnded={(event) => finish(event.currentTarget)}
            onPlay={() => {
              setPlaying(true);
              setPlaybackBlocked(false);
            }}
            onLoadedData={() => setReadySource(src)}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => {
              setReadySource(src);
              setBuffering(false);
            }}
            onPause={() => {
              setPlaying(false);
              setBuffering(false);
            }}
            preload="none"
            onTimeUpdate={(event) => {
              if (
                !audience &&
                !mine &&
                !post.viewed &&
                !counted.current &&
                event.currentTarget.currentTime >= 3
              ) {
                counted.current = true;
                // One attempt per mounted clip, even on an unreliable connection.
                void changeFeed({ id: post.id, kind: "view" }).catch(
                  () => undefined,
                );
              }
            }}
          />
        ) : (
          <p>Video unavailable. Refresh to try again.</p>
        )}
        {src && !playbackBlocked && (readySource !== src || buffering) && (
          <span className={styles.videoLoading} aria-hidden="true">
            Loading video…
          </span>
        )}
      </div>
      {playbackBlocked && !playing && (
        <button
          type="button"
          className={styles.playFallback}
          onClick={togglePlay}
        >
          <Icon name="play" />
          Play this video
        </button>
      )}
      <div className={styles.videoControls}>
        <button
          type="button"
          aria-label={playing ? "Pause video" : "Play video"}
          onClick={togglePlay}
        >
          <Icon name={playing ? "pause" : "play"} />
        </button>
        <button
          type="button"
          aria-label={isMuted ? "Turn sound on" : "Mute video"}
          onClick={toggleSound}
        >
          <Icon name={isMuted ? "mute" : "sound"} />
        </button>
      </div>
      {offerAutoplay && post.src && (
        <button
          type="button"
          className={styles.autoplayOption}
          onClick={() => {
            autoplayOptIn = true;
            if (ref.current?.paused) togglePlay();
            window.dispatchEvent(new Event("builder-feed-autoplay"));
          }}
        >
          Enable autoplay
        </button>
      )}
      {feedPlayback && (
        <div className={styles.desktopReelNavigation}>
          <button
            type="button"
            aria-label="Previous video"
            onClick={() => {
              if (articleRef.current)
                moveReel(articleRef.current, "previous", true);
            }}
          >
            <Icon name="next" />
          </button>
          <button
            type="button"
            aria-label="Next video"
            onClick={() => {
              if (articleRef.current)
                moveReel(articleRef.current, "next", true);
            }}
          >
            <Icon name="next" />
          </button>
        </div>
      )}
      <div className={styles.story}>
        {post.author && post.handle && (
          <div className={styles.creator}>
            <Link
              className={styles.creatorLink}
              aria-label={`Open @${post.handle} profile`}
              href={`/builder-feed/profile?builder=${post.author}`}
              prefetch={false}
            >
              <BuilderAvatar card={post.card} fallback={post.handle} />
              <span>{post.card?.name || `@${post.handle}`}</span>
            </Link>
            {!mine && !audience && (
              <button
                disabled={busy}
                onClick={() => void change("follow")}
                aria-pressed={following}
              >
                {following ? "Following" : "Follow"}
              </button>
            )}
          </div>
        )}
        {post.reshared_by && (
          <p className={styles.credit}>Reposted by @{post.reshared_by}</p>
        )}
        <h2>{post.title}</h2>
        <p className={styles.caption}>
          {audience
            ? post.caption
            : post.caption
                ?.split(/((?<![\w.@%+\-])@[a-z][a-z0-9_]{2,29}(?![\w@]))/i)
                .map((part, index) =>
                  index % 2 === 1 ? (
                    <Link
                      key={index}
                      href={`/builder-feed/mention/${part.slice(1).toLowerCase()}`}
                      prefetch={false}
                    >
                      {part}
                    </Link>
                  ) : (
                    part
                  ),
                )}
        </p>
        <Link
          className={styles.tryLink}
          href={
            audience ? "/real-quests" : `/real-quests?inspiration=${post.id}`
          }
          prefetch={false}
        >
          <Icon name="quests" />
          Try my own version
        </Link>
      </div>
      <div className={styles.rail} aria-label="Video actions">
        <button
          disabled={busy || !!audience}
          aria-label={liked ? "Unlike video" : "Like video"}
          aria-pressed={liked}
          onClick={() => void change("like")}
        >
          <Icon name="heart" filled={liked} />
          {post.likes !== undefined && (
            <span>
              {Math.max(0, post.likes + Number(liked) - Number(post.liked))}
            </span>
          )}
        </button>
        <button
          type="button"
          aria-label={
            commentCount === undefined
              ? "Comments"
              : `Comments, ${commentCount} ${commentCount === 1 ? "comment" : "comments"}`
          }
          onClick={() => {
            setCommentOpen(true);
            commentDialog.current?.showModal();
          }}
        >
          <Icon name="comment" />
          {commentCount !== undefined && <span>{commentCount}</span>}
        </button>
        {mine || audience ? (
          <button
            type="button"
            aria-label={mine ? "Share my video" : "Share video"}
            disabled={audience === "project"}
            onClick={() => void shareOwnVideo()}
          >
            <Icon name="share" />
            <span>Share</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            aria-label={reposted ? "Undo repost" : "Repost"}
            aria-pressed={reposted}
            onClick={() => void change("repost")}
          >
            <Icon name="repost" />
            <span>Repost</span>
          </button>
        )}
        <button
          type="button"
          className={styles.viewCount}
          disabled={!!audience}
          aria-label={
            post.views === undefined
              ? "Views"
              : `Engagement, ${post.views} views`
          }
          onClick={() => {
            setEngagementOpen(true);
            engagementDialog.current?.showModal();
          }}
        >
          <Icon name="eye" />
          {post.views}
        </button>
        <details className={styles.menu} ref={reelMenu}>
          <summary aria-label="More options">
            <Icon name="more" />
          </summary>
          <div className={styles.reelMenuPanel}>
            {audience ? (
              (reportForm ?? <p>Public build</p>)
            ) : mine ? (
              <>
                {publicWelcome !== undefined && (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      const show = !onWelcome;
                      if (
                        show &&
                        !window.confirm(
                          "Anyone can view or copy this video without signing in. Only share it if you have permission from everyone shown and it contains no private information. Show on the public welcome screen?",
                        )
                      )
                        return;
                      setBusy(true);
                      try {
                        if (await changePublicWelcome(post.id, show)) {
                          setOnWelcome(show);
                          setMessage(
                            show
                              ? "Your video is on the public welcome screen."
                              : "Your video is off the public welcome screen.",
                          );
                        } else
                          setMessage(
                            "Could not change who can see this video. Try again.",
                          );
                      } catch {
                        setMessage(
                          "Could not change who can see this video. Try again.",
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {onWelcome
                      ? "Remove from public welcome"
                      : "Show on public welcome"}
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Remove this video from PipuPath?"))
                      void change("remove");
                  }}
                >
                  Remove my video
                </button>
              </>
            ) : (
              <>
                <button disabled={busy} onClick={() => setReport(!report)}>
                  Report video
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Block this builder in PipuPath?"))
                      void change("block");
                  }}
                >
                  Block builder
                </button>
                {report && (
                  <div className={styles.buttons}>
                    <button
                      disabled={busy}
                      onClick={() => void change("report", "private_info")}
                    >
                      Private information
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void change("report", "harassment")}
                    >
                      Harassment
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void change("report", "unsafe")}
                    >
                      Unsafe content
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void change("report", "other")}
                    >
                      Other
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </details>
      </div>
      <dialog
        ref={engagementDialog}
        className={styles.dialog}
        aria-label="Who engaged?"
        onClose={() => setEngagementOpen(false)}
      >
        <div className={styles.buttons}>
          <h2>Who engaged?</h2>
          <button
            type="button"
            onClick={() => engagementDialog.current?.close()}
          >
            Close
          </button>
        </div>
        {engagementOpen && <Engagement postId={post.id} mine={mine} />}
      </dialog>
      <dialog
        ref={commentDialog}
        className={styles.dialog}
        aria-label="Comments"
        onClose={() => setCommentOpen(false)}
      >
        <div className={styles.buttons}>
          <h2>Comments</h2>
          <button type="button" onClick={() => commentDialog.current?.close()}>
            Close
          </button>
        </div>
        {commentOpen && audience && (
          <p>Comments are unavailable for this video.</p>
        )}
        {!audience && (commentOpen || focusComment) && (
          <Comments
            postId={post.id}
            focus={focusComment}
            onChanged={(delta) =>
              setCommentAdjustment((previous) => ({
                base: post.comment_count,
                delta:
                  (previous.base === post.comment_count ? previous.delta : 0) +
                  delta,
              }))
            }
          />
        )}
      </dialog>
      {message && (
        <p className={styles.popMessage} role="status">
          {message}
        </p>
      )}
    </article>
  );
}
function Engagement({ postId, mine }: { postId: string; mine: boolean }) {
  const [data, setData] = useState<FeedEngagement | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void readEngagement(postId)
      .then((value) => {
        if (!active) return;
        if (value) setData(value);
        else setFailed(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [postId]);
  if (failed)
    return (
      <p role="status">Engagement could not load. Reopen it to try again.</p>
    );
  if (!data) return <p role="status">Loading engagement…</p>;
  return (
    <section className={styles.engagement}>
      <p>
        <strong>{data.views}</strong> {data.views === 1 ? "view" : "views"} ·{" "}
        <strong>{data.likes}</strong> {data.likes === 1 ? "like" : "likes"}
      </p>
      <p>Views are anonymous.</p>
      {mine && (
        <>
          <h3>Who liked this build</h3>
          {data.people.length ? (
            <ul>
              {data.people.map((person) => (
                <li key={person.id}>
                  <Link
                    href={`/builder-feed/profile?builder=${person.id}`}
                    prefetch={false}
                  >
                    {person.name}
                    <small>@{person.handle}</small>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>No named likes to show yet.</p>
          )}
        </>
      )}
    </section>
  );
}

function Comments({
  postId,
  focus,
  onChanged,
}: {
  postId: string;
  focus?: string;
  onChanged: (countDelta: number) => void;
}) {
  const [rows, setRows] = useState<FeedComment[] | null>(null);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    void readComments(postId, focus)
      .then((value) => {
        if (!current) return;
        if (value) setRows(value);
        else setMessage("Comments are unavailable right now.");
      })
      .catch(() => {
        if (current) setMessage("Comments are unavailable right now.");
      });
    return () => {
      current = false;
    };
  }, [postId, focus]);
  async function change(kind: "add" | "report" | "delete", id: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (!(await changeComment(kind, id, text))) throw Error();
      if (kind === "add") setText("");
      if (kind === "report") setMessage("Reported and hidden for you.");
      onChanged(kind === "add" ? 1 : -1);
      setRows(await readComments(postId, focus));
    } catch {
      setMessage(
        kind === "add"
          ? "Couldn’t post. Keep it short and leave out links and contact details."
          : "Couldn’t update that comment.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.comments} aria-label="Project comments">
      {rows === null && !message && <p role="status">Loading comments…</p>}
      {rows?.length === 0 && (
        <p>No comments yet. Ask how they made it or share a useful idea.</p>
      )}
      {rows?.map((row) => (
        <div
          key={row.id}
          className={row.id === focus ? styles.focusComment : undefined}
        >
          <strong>@{row.name}</strong>
          <p>{row.body}</p>
          <button
            disabled={busy}
            onClick={() => void change(row.mine ? "delete" : "report", row.id)}
          >
            {row.mine ? "Delete my comment" : "Report comment"}
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void change("add", postId);
        }}
      >
        <label>
          Comment on the build{" "}
          <textarea
            value={text}
            maxLength={240}
            onChange={(e) => setText(e.target.value)}
            required
          />
        </label>
        <button type="submit" disabled={busy || !text.trim()}>
          Post comment
        </button>
      </form>
      {message && <p role="status">{message}</p>}
    </section>
  );
}

export function BuilderAvatar({
  card,
  fallback,
  large = false,
}: {
  card?: Pick<FeedCard, "name" | "avatar"> | null;
  fallback: string;
  large?: boolean;
}) {
  const preview = useRef<HTMLDialogElement>(null);
  const avatar = (
    <span
      aria-hidden="true"
      className={`${styles.avatar} ${large && !card?.avatar ? styles.avatarLarge : ""}`}
      style={
        card?.avatar ? { backgroundImage: `url("${card.avatar}")` } : undefined
      }
    >
      {!card?.avatar && (card?.name || fallback).slice(0, 1).toUpperCase()}
    </span>
  );
  if (!large || !card?.avatar) return avatar;

  return (
    <>
      <button
        type="button"
        className={`${styles.avatarLarge} ${styles.avatarOpen}`}
        aria-label="View profile picture"
        aria-haspopup="dialog"
        onClick={() => preview.current?.showModal()}
      >
        {avatar}
      </button>
      <dialog
        ref={preview}
        className={styles.avatarPreview}
        aria-label="Profile picture"
      >
        <form method="dialog">
          <button type="submit">Close</button>
        </form>
        <Image
          src={card.avatar}
          alt={`Profile picture of ${card.name || fallback}`}
          width={512}
          height={512}
          unoptimized
        />
      </dialog>
    </>
  );
}

export function FollowProfile({
  builder,
  following,
}: {
  builder: string;
  following: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(following);
  const [error, setError] = useState(false);
  async function toggle() {
    const next = !selected;
    setBusy(true);
    setError(false);
    try {
      if (!(await followFeedProfile(builder, next))) throw new Error();
      setSelected(next);
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.profileFollow}>
      <button
        type="button"
        aria-pressed={selected}
        disabled={busy}
        onClick={() => void toggle()}
      >
        {selected ? "Unfollow" : "Follow"}
      </button>
      {error && <p role="status">Couldn’t update who you follow. Try again.</p>}
    </div>
  );
}

export function ProfileEditor({ card, bio }: { card: FeedCard; bio: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function save(data: FormData) {
    const name = data.get("displayName");
    const handle = data.get("handle");
    const description = data.get("bio");
    const file = data.get("avatar");
    const remove = data.get("removePhoto") === "on";
    if (
      typeof name !== "string" ||
      typeof handle !== "string" ||
      typeof description !== "string"
    )
      return;
    setBusy(true);
    setNote("");
    try {
      let prepared: File | null = null;
      if (!remove && file instanceof File && file.size > 0) {
        setNote("Preparing your photo…");
        try {
          const { compressBuilderAvatar } =
            await import("@/modules/builder-feed/compress-avatar");
          prepared = await compressBuilderAvatar(file);
        } catch (error) {
          setNote(
            error instanceof Error
              ? error.message
              : "Couldn’t open this photo. Try a different image.",
          );
          return;
        }
      }
      const storage =
        prepared || remove
          ? (await import("@/lib/supabase/browser"))
              .createBrowserSupabaseClient()
              .storage.from(avatarBucket)
          : null;
      const path = `${card.id}/avatar`;
      let photo = card.photo && !remove;
      if (prepared && storage) {
        setNote("Uploading your photo…");
        const result = await storage.upload(path, prepared, {
          upsert: true,
          contentType: prepared.type,
        });
        if (result.error) throw Error();
        photo = true;
      }
      const result = await saveFeedProfile({
        name,
        photo,
        handle,
        bio: description,
      });
      if (result === "taken") {
        setNote("That @username is taken. Try another.");
        return;
      }
      if (result === "invalid") {
        setNote(
          "Check your name, @username, and bio. Leave out links and contact details.",
        );
        return;
      }
      if (result !== "saved") throw Error();
      if (remove) await storage?.remove([path]);
      setNote("Feed profile saved.");
      router.refresh();
    } catch {
      setNote("Couldn’t save your feed profile. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className={styles.profileEdit}>
      <summary>Edit Profile</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void save(new FormData(e.currentTarget));
        }}
      >
        <label>
          Display name{" "}
          <input
            name="displayName"
            maxLength={40}
            defaultValue={card.name === card.handle ? "" : card.name}
          />
        </label>
        <label>
          Feed @username
          <input
            name="handle"
            aria-describedby="feed-username-help"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            minLength={3}
            maxLength={30}
            pattern="[A-Za-z][A-Za-z0-9_]{2,29}"
            defaultValue={card.handle}
            required
          />
        </label>
        <small id="feed-username-help">
          3–30 letters, numbers or underscores. Start with a letter. This won’t
          change your username outside Builder Feed.
        </small>
        <label>
          Short bio{" "}
          <textarea name="bio" rows={3} maxLength={120} defaultValue={bio} />
        </label>
        <label>
          Profile photo <input name="avatar" type="file" accept="image/*" />
        </label>
        {card.photo && (
          <label>
            <input type="checkbox" name="removePhoto" /> Remove current photo
          </label>
        )}
        <small>
          Other members of Builder Feed can see these details. Leave out contact
          information. A photo is optional.
        </small>
        <button type="submit" disabled={busy}>
          Save profile
        </button>
      </form>
      {note && <p role="status">{note}</p>}
    </details>
  );
}

export function ProfilePosts({
  posts,
  showViews = false,
}: {
  posts: {
    id: string;
    author: string;
    title: string;
    src: string | null;
    views?: number;
  }[];
  showViews?: boolean;
}) {
  if (!posts.length)
    return <p className={styles.noProfilePosts}>No posts yet.</p>;
  return (
    <ul className={styles.profileGrid} aria-label="Builder posts">
      {posts.map((post) => (
        <li key={post.id}>
          <Link
            href={`/builder-feed?post=${post.id}&author=${post.author}`}
            prefetch={false}
            aria-label={post.title}
            aria-describedby={
              showViews && typeof post.views === "number"
                ? `profile-views-${post.id}`
                : undefined
            }
          >
            {post.src ? (
              <video
                src={post.src + "#t=0.12"}
                muted
                playsInline
                preload="metadata"
                aria-hidden="true"
              />
            ) : (
              <Icon name="feed" />
            )}
            <span>
              <Icon name="play" />
              {post.title}
            </span>
            {showViews && typeof post.views === "number" && (
              <span
                className={styles.profileViews}
                id={`profile-views-${post.id}`}
              >
                {post.views} {post.views === 1 ? "view" : "views"}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
