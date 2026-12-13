"use client";

import { useClipSource } from "./use-clip-source";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import {
  changeFeed,
  changePublicWelcome,
  changeComment,
  readComments,
  readEngagement,
  publishClip,
  reserveClip,
  saveFeedProfile,
  followFeedProfile,
} from "@/modules/builder-feed/actions";
import {
  avatarBucket,
  clipBucket,
  type FeedPost,
  type FeedCard,
  type FeedComment,
  type FeedEngagement,
} from "@/modules/builder-feed/contract";
import styles from "./screen.module.css";
import {
  clipNeedsCompression,
  checkFeedClipLength,
  maxClipSeconds,
  compressBuilderClip,
} from "@/modules/builder-feed/compress-clip";
import { compressBuilderAvatar } from "@/modules/builder-feed/compress-avatar";
import {
  beginStudentClipPost,
  reserveStudentClip,
  shareUploadedStudentClip,
} from "@/modules/builder-feed/student-draft-actions";
import { uploadBuilderClip } from "@/modules/builder-feed/upload-clip";
import { Icon } from "./feed-icon";

// One choice for the current feed session; a fresh page always starts muted.
let feedMuted = true;
const soundListeners = new Set<() => void>();
const getFeedMuted = () => feedMuted;
const getInitialMuted = () => true;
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
  advanceOnEnd = false,
  jumpToPost = false,
}: {
  post: Omit<FeedPost, "viewed"> & {
    viewed?: boolean;
    src: string | null;
    poster?: string;
    card?: FeedCard | null;
  };
  mine: boolean;
  publicWelcome?: boolean;
  focusComment?: string;
  advanceOnEnd?: boolean;
  jumpToPost?: boolean;
}) {
  const router = useRouter();
  const { src, stale, refresh } = useClipSource(post.src, post.id, post.author);
  const ref = useRef<HTMLVideoElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const counted = useRef(false);
  const visibleClip = useRef(false);
  const commentDialog = useRef<HTMLDialogElement>(null);
  const engagementDialog = useRef<HTMLDialogElement>(null);
  const [engagementOpen, setEngagementOpen] = useState(false);
  const userPaused = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const isMuted = useSyncExternalStore(
    subscribeToFeedSound,
    getFeedMuted,
    getInitialMuted,
  );
  const [liked, setLiked] = useState(post.liked);
  const [following, setFollowing] = useState(post.following);
  const [reposted, setReposted] = useState(post.reposted);
  const [commentOpen, setCommentOpen] = useState(false);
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
      ref.current?.pause();
      commentDialog.current.showModal();
    }
  }, [focusComment]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const card = el.closest("article") ?? el;
    const scrollRoot = el.closest("[data-feed-scroll]");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    el.defaultMuted = true;
    let visible = false;
    let pending = false;
    let disposed = false;
    function sync() {
      if (!el || disposed) return;
      const shouldPlay =
        visible &&
        !document.hidden &&
        !userPaused.current &&
        !motion.matches &&
        !commentDialog.current?.open &&
        !engagementDialog.current?.open &&
        !document.querySelector("dialog[data-feed-composer]:modal");
      el.autoplay = shouldPlay;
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
        .catch((error: unknown) => {
          if (
            !disposed &&
            visible &&
            error instanceof DOMException &&
            error.name === "NotAllowedError"
          )
            setPlaybackBlocked(true);
        })
        .finally(() => {
          pending = false;
        });
    }
    function measure() {
      const box = card.getBoundingClientRect();
      const frame = scrollRoot?.getBoundingClientRect();
      const onScreen = Math.max(
        0,
        Math.min(
          box.bottom,
          frame?.bottom ?? window.innerHeight,
          window.innerHeight,
        ) - Math.max(box.top, frame?.top ?? 0, 0),
      );
      visible = box.height > 0 && onScreen / box.height >= 0.75;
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
    const frame = requestAnimationFrame(measure);
    scrollRoot?.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("pageshow", measure);
    window.addEventListener("focus", measure);
    window.addEventListener("builder-capture-change", measure);
    document.addEventListener("visibilitychange", measure);
    el.addEventListener("canplay", sync);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      scrollRoot?.removeEventListener("scroll", measure);
      window.removeEventListener("pageshow", measure);
      window.removeEventListener("focus", measure);
      window.removeEventListener("builder-capture-change", measure);
      document.removeEventListener("visibilitychange", measure);
      el.removeEventListener("canplay", sync);
      el.autoplay = false;
      el.pause();
    };
  }, [src, stale, refresh]);
  function togglePlay() {
    const el = ref.current;
    if (!el) return;
    if (el.paused) {
      userPaused.current = false;
      el.muted = getFeedMuted();
      if (el.error || stale())
        void refresh().then((ok) => {
          if (!ok) setPlaybackBlocked(true);
        });
      else
        void el
          .play()
          .catch(() => setMessage("Couldn’t play this clip. Try again."));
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
  function advance() {
    setPlaying(false);
    const article = articleRef.current;
    const feed = article?.parentElement;
    if (
      !advanceOnEnd ||
      !article ||
      !feed ||
      document.hidden ||
      userPaused.current ||
      document.querySelector("dialog:modal") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const box = article.getBoundingClientRect();
    const frame = feed.getBoundingClientRect();
    const overlap =
      Math.min(box.bottom, frame.bottom) - Math.max(box.top, frame.top);
    if (box.height <= 0 || overlap < box.height * 0.75) return;
    let next = article.nextElementSibling;
    while (next && !next.matches("article[data-playable]"))
      next = next.nextElementSibling;
    if (next) next.scrollIntoView({ block: "start", behavior: "smooth" });
    else
      feed.querySelector<HTMLAnchorElement>("[data-feed-next-page]")?.click();
  }
  async function shareOwnVideo() {
    const url = new URL("/builder-feed", window.location.origin);
    url.searchParams.set("post", post.id);
    url.searchParams.set("author", post.author);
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
    if (busy) return;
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
      if (kind === "follow") {
        setFollowing(enabled);
        router.refresh();
      }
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
      data-playable={post.src ? "" : undefined}
      aria-label={post.title}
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
            aria-label={post.title}
            poster={post.poster}
            muted={isMuted}
            playsInline
            onEnded={advance}
            onPlay={() => {
              setPlaying(true);
              setPlaybackBlocked(false);
            }}
            onPause={() => setPlaying(false)}
            preload="none"
            onTimeUpdate={(event) => {
              if (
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
      </div>
      {playbackBlocked && !playing && (
        <button
          type="button"
          className={styles.playFallback}
          onClick={togglePlay}
        >
          <Icon name="play" />
          Tap to play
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
      <div className={styles.story}>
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
          {!mine && (
            <button
              disabled={busy}
              onClick={() => void change("follow")}
              aria-pressed={following}
            >
              {following ? "Following" : "Follow"}
            </button>
          )}
        </div>
        {post.reshared_by && (
          <p className={styles.credit}>Reposted by @{post.reshared_by}</p>
        )}
        <h2>{post.title}</h2>
        <p className={styles.caption}>{post.caption}</p>
        <Link
          className={styles.tryLink}
          href={`/real-quests?inspiration=${post.id}`}
          prefetch={false}
        >
          <Icon name="quests" />
          Try my own version
        </Link>
      </div>
      <div className={styles.rail} aria-label="Video actions">
        <button
          disabled={busy}
          aria-label={liked ? "Unlike video" : "Like video"}
          aria-pressed={liked}
          onClick={() => void change("like")}
        >
          <Icon name="heart" filled={liked} />
          <span>
            {Math.max(0, post.likes + Number(liked) - Number(post.liked))}
          </span>
        </button>
        <button
          type="button"
          aria-label={
            post.comment_count === undefined
              ? "Comments"
              : `Comments, ${post.comment_count} ${post.comment_count === 1 ? "comment" : "comments"}`
          }
          onClick={() => {
            ref.current?.pause();
            setCommentOpen(true);
            commentDialog.current?.showModal();
          }}
        >
          <Icon name="comment" />
          {post.comment_count !== undefined && (
            <span>{post.comment_count}</span>
          )}
        </button>
        {mine ? (
          <button
            type="button"
            aria-label="Share my video"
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
          aria-label={`Engagement, ${post.views} views`}
          onClick={() => {
            ref.current?.pause();
            setEngagementOpen(true);
            engagementDialog.current?.showModal();
          }}
        >
          <Icon name="eye" />
          {post.views}
        </button>
        <details className={styles.menu}>
          <summary aria-label="More options">
            <Icon name="more" />
          </summary>
          {mine ? (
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
        onClose={() => setCommentOpen(false)}
      >
        <div className={styles.buttons}>
          <h2>Comments</h2>
          <button type="button" onClick={() => commentDialog.current?.close()}>
            Close
          </button>
        </div>
        {(commentOpen || focusComment) && (
          <Comments
            postId={post.id}
            focus={focusComment}
            onChanged={router.refresh}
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
  onChanged: () => void;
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
      onChanged();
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
  return (
    <span
      aria-hidden="true"
      className={`${styles.avatar} ${large ? styles.avatarLarge : ""}`}
      style={
        card?.avatar ? { backgroundImage: `url("${card.avatar}")` } : undefined
      }
    >
      {!card?.avatar && (card?.name || fallback).slice(0, 1).toUpperCase()}
    </span>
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
      const storage = createBrowserSupabaseClient().storage.from(avatarBucket);
      const path = `${card.id}/avatar`;
      let photo = card.photo && !remove;
      if (prepared) {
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
      if (remove) await storage.remove([path]);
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
              <span className={styles.profileViews}>
                {post.views} {post.views === 1 ? "view" : "views"}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Composer({
  onPreviewPost,
  publicAudience = false,
  studentProject,
}: {
  studentProject?: { canShare: boolean; draft?: string };
  onPreviewPost?: (file: File, caption: string) => void;
  publicAudience?: boolean;
} = {}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const camera = useRef<HTMLVideoElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const nativeCamera = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const cutoff = useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = useRef(0);
  const previewRef = useRef("");
  const youthDraft = useRef<string | null>(null);
  const compression = useRef<AbortController | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  function stopCamera() {
    request.current++;
    if (cutoff.current) clearTimeout(cutoff.current);
    const active = recorder.current;
    if (active && active.state !== "inactive") {
      active.onstop = null;
      active.stop();
    }
    recorder.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setReady(false);
    setRecording(false);
  }
  useEffect(
    () => () => {
      request.current++;
      compression.current?.abort();
      if (cutoff.current) clearTimeout(cutoff.current);
      stream.current?.getTracks().forEach((track) => track.stop());
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );
  async function openCamera() {
    stopCamera();
    const token = request.current;
    setMessage("Opening camera…");
    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      )
        throw Error();
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 720 },
          height: { ideal: 1280 },
        },
        audio: false,
      });
      if (token !== request.current || !dialog.current?.open) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      if (camera.current) {
        camera.current.srcObject = media;
        void camera.current.play().catch(() => {});
      }
      setReady(true);
      setMessage("");
    } catch {
      if (token === request.current)
        setMessage(
          "Camera isn’t available here. You can use the phone camera or Gallery.",
        );
    }
  }
  async function accept(file: File | null, boundedRecording = false) {
    if (!file || !file.size) return;
    compression.current?.abort();
    const controller = new AbortController();
    compression.current = controller;
    stopCamera();
    let readyFile = file;
    const resizing = Boolean(studentProject) || clipNeedsCompression(file);
    if (resizing || !boundedRecording) {
      setCompressing(true);
      setMessage(
        resizing
          ? "Compressing on this phone. Keep this screen open."
          : "Checking clip length…",
      );
      try {
        if (resizing) {
          readyFile = await compressBuilderClip(
            file,
            controller.signal,
            (percent) => {
              if (!controller.signal.aborted)
                setMessage(
                  `Compressing on this phone: ${percent}%. Keep this screen open.`,
                );
            },
            studentProject ? { privateProject: true } : undefined,
          );
        } else {
          await checkFeedClipLength(file, controller.signal);
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setMessage(
            error instanceof Error
              ? error.message
              : "Couldn’t prepare this clip.",
          );
        return;
      } finally {
        if (!controller.signal.aborted) setCompressing(false);
      }
    } else {
      setCompressing(false);
    }
    if (controller.signal.aborted || !dialog.current?.open) return;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = URL.createObjectURL(readyFile);
    setPreview(previewRef.current);
    setClip(readyFile);
    setMessage(
      resizing ? "Compressed and ready. Review it before posting." : "",
    );
  }
  function record() {
    if (!stream.current) return;
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      return;
    }
    const mime = (["video/webm", "video/mp4"] as const).find((type) =>
      MediaRecorder.isTypeSupported(type),
    );
    if (!mime) {
      setMessage(
        "Use the phone camera or Gallery to choose an MP4 or WebM clip.",
      );
      return;
    }
    try {
      const mr = new MediaRecorder(stream.current, {
        mimeType: mime,
        videoBitsPerSecond: 340_000,
      });
      const chunks: Blob[] = [];
      recorder.current = mr;
      mr.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      mr.onstop = () => {
        setRecording(false);
        if (!chunks.some((chunk) => chunk.size > 0)) {
          setMessage(
            "The clip was too short. Record for a second or choose Gallery.",
          );
          return;
        }
        accept(
          new File(
            chunks,
            mime === "video/mp4" ? "pipu-build.mp4" : "pipu-build.webm",
            { type: mime },
          ),
          true,
        );
      };
      mr.onerror = () => {
        stopCamera();
        setMessage("Recording stopped. Try Gallery instead.");
      };
      mr.start(300);
      setRecording(true);
      cutoff.current = setTimeout(
        () => {
          if (mr.state === "recording") mr.stop();
        },
        (studentProject ? 60 : maxClipSeconds) * 1000 - 250,
      );
    } catch {
      setMessage("Can’t record here. Try the phone camera or Gallery.");
    }
  }
  function resetClip() {
    youthDraft.current = null;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = "";
    setPreview("");
    setClip(null);
  }
  async function upload(data: FormData, submitter: HTMLElement | null) {
    if (!clip) return;
    const raw = data.get("caption");
    const caption = typeof raw === "string" ? raw.trim() : "";
    if (onPreviewPost) {
      onPreviewPost(clip, caption);
      dialog.current?.close();
      return;
    }
    if (studentProject) {
      const share =
        studentProject.canShare && submitter?.dataset.projectShare === "true";
      if (share && data.get("projectAcknowledged") !== "on") {
        setMessage(
          "Confirm the clip contains only your project before sharing.",
        );
        return;
      }
      setBusy(true);
      setMessage("Uploading your private clip…");
      try {
        const id =
          studentProject.draft ?? youthDraft.current ?? crypto.randomUUID();
        youthDraft.current = id;
        const path = studentProject.draft
          ? await reserveStudentClip(id)
          : await beginStudentClipPost(id);
        if (!path) throw Error();
        const result = await createBrowserSupabaseClient()
          .storage.from("student-project-clips")
          .upload(path, clip, { contentType: clip.type, upsert: false });
        if (result.error) throw Error();
        if (share) {
          const published = await shareUploadedStudentClip(id, true).catch(
            () => false,
          );
          if (!published) {
            dialog.current?.close();
            router.push("/builder-feed/projects?result=share_saved_private");
            return;
          }
          dialog.current?.close();
          router.push("/builder-feed?student=" + id);
        } else {
          dialog.current?.close();
          router.push("/builder-feed/projects?result=clip_saved");
        }
      } catch {
        setMessage(
          "Couldn’t confirm this upload. Check My projects before trying again.",
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    setMessage("Uploading your clip…");
    let cleanupClip: (() => Promise<unknown>) | undefined;
    try {
      const id = crypto.randomUUID();
      const client = createBrowserSupabaseClient();
      const storage = client.storage.from(clipBucket);
      setMessage("Preparing upload…");
      const path = await reserveClip(id);
      if (!path) {
        setMessage(
          "Upload unavailable. The pilot limit is five attempts a day.",
        );
        return;
      }
      cleanupClip = () => storage.remove([path]);
      const {
        data: { session },
        error,
      } = await client.auth.getSession();
      if (error || !session) throw Error();
      setMessage("Uploading… 0%");
      await uploadBuilderClip(clip, path, session.access_token, (percent) =>
        setMessage(`Uploading… ${percent}%`),
      );
      setMessage("Adding the clip to the feed…");
      const title = caption.slice(0, 90) || "My build";
      const audience =
        publicAudience && data.get("audience") === "public"
          ? "public"
          : "signed-in";
      if (
        !(await publishClip(
          id,
          title,
          caption || "A build in progress.",
          audience,
        ))
      )
        throw Error();
      dialog.current?.close();
      router.replace(`/builder-feed?posted=${id}`, { scroll: false });
    } catch {
      if (cleanupClip) await cleanupClip().catch(() => undefined);
      setMessage(
        "Couldn’t post this clip. It’s still here if you want to retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className={`${styles.primary} ${styles.centerPost}`}
        aria-label={
          studentProject?.draft ? "Add a project clip" : "Post a build"
        }
        onClick={() => {
          setMessage("");
          dialog.current?.showModal();
          window.dispatchEvent(new Event("builder-capture-change"));
          void openCamera();
        }}
      >
        <Icon name="plus" />
      </button>
      <dialog
        ref={dialog}
        className={`${styles.dialog} ${styles.capture}`}
        data-feed-composer=""
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => {
          compression.current?.abort();
          setCompressing(false);
          stopCamera();
          resetClip();
          setMessage("");
          window.dispatchEvent(new Event("builder-capture-change"));
        }}
      >
        <div className={styles.captureTop}>
          <h2>
            {compressing ? "Preparing clip" : clip ? "Review clip" : "Camera"}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
        </div>
        <input
          ref={gallery}
          type="file"
          accept="video/*"
          aria-label="Gallery video"
          hidden
          onChange={(e) => {
            accept(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        <input
          ref={nativeCamera}
          type="file"
          accept="video/*"
          capture="environment"
          aria-label="Phone camera video"
          hidden
          onChange={(e) => {
            accept(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        {!clip ? (
          <>
            <div className={styles.captureStage}>
              <video
                ref={camera}
                autoPlay
                muted
                playsInline
                aria-label="Camera preview"
              />
              {!ready && (
                <span aria-hidden="true">
                  <Icon name="feed" />
                </span>
              )}
            </div>
            <div className={styles.captureBottom}>
              <button
                type="button"
                disabled={recording || compressing}
                onClick={() => nativeCamera.current?.click()}
              >
                Phone camera
              </button>
              <button
                type="button"
                className={styles.record}
                disabled={!ready || compressing}
                aria-label={recording ? "Stop recording" : "Record video"}
                onClick={record}
              >
                {recording ? <Icon name="pause" /> : <span />}
              </button>
              <button
                type="button"
                disabled={recording || compressing}
                onClick={() => gallery.current?.click()}
              >
                Gallery
              </button>
            </div>
            {!compressing && (
              <small>
                {studentProject
                  ? "One minute maximum. Sound is removed before uploading."
                  : "Keep it around 90 seconds. Two minutes maximum."}
              </small>
            )}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy)
                void upload(
                  new FormData(e.currentTarget),
                  (e.nativeEvent as SubmitEvent).submitter,
                );
            }}
          >
            <div className={styles.captureStage}>
              <video
                src={preview}
                controls
                playsInline
                aria-label="Selected clip"
              />
            </div>
            {!studentProject && (
              <label>
                Add a caption (optional)
                <textarea name="caption" maxLength={350} rows={2} />
              </label>
            )}
            {studentProject?.canShare && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="projectAcknowledged" />
                This clip shows what I built, tested, or improved. It doesn’t
                show faces, names, contact details, or school identifiers.
                Approved PipuPath participants who know my exact @username can
                find it.
              </label>
            )}
            {!studentProject && publicAudience && !onPreviewPost && (
              <fieldset className="my-3 space-y-2 text-sm">
                <legend className="font-semibold">Who can watch?</legend>
                <label className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="audience"
                    value="signed-in"
                    defaultChecked
                  />
                  Signed-in only
                </label>
                <label className="flex items-start gap-2">
                  <input type="radio" name="audience" value="public" />
                  Make public
                </label>
                <small>
                  Anyone can watch a public video without an account. Only make
                  it public if you have permission from everyone shown and it
                  contains no private information.
                </small>
              </fieldset>
            )}
            <div className={styles.captureBottom}>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  resetClip();
                  setMessage("");
                  requestAnimationFrame(() => void openCamera());
                }}
              >
                Choose again
              </button>
              {studentProject ? (
                <>
                  <button type="submit" disabled={busy}>
                    Save privately
                  </button>
                  {studentProject.canShare ? (
                    <button
                      type="submit"
                      className={styles.primary}
                      data-project-share="true"
                      disabled={busy}
                    >
                      Share to Builder Feed
                    </button>
                  ) : null}
                </>
              ) : (
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={busy}
                >
                  {onPreviewPost ? "Post to this preview" : "Post to feed"}
                </button>
              )}
            </div>
          </form>
        )}
        <p role="status">{message}</p>
        {onPreviewPost && (
          <small>
            Preview only. Your clip stays in this tab and disappears when you
            reload.
          </small>
        )}
      </dialog>
    </>
  );
}
