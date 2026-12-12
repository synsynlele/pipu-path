"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import {
  changeFeed,
  changeComment,
  readComments,
  publishClip,
  reserveClip,
} from "@/modules/builder-feed/actions";
import {
  byteLimit,
  clipBucket,
  clipTypes,
  type FeedPost,
  type FeedComment,
} from "@/modules/builder-feed/contract";
import styles from "./screen.module.css";

export function PostCard({
  post,
  mine,
}: {
  post: FeedPost & { src: string | null };
  mine: boolean;
}) {
  const router = useRouter();
  const ref = useRef<HTMLVideoElement>(null);
  const counted = useRef(false);
  const [liked, setLiked] = useState(post.liked);
  const [following, setFollowing] = useState(post.following);
  const [reposted, setReposted] = useState(post.reposted);
  const [commentOpen, setCommentOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [report, setReport] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.5) el.pause();
      },
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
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
      if (kind === "repost") {
        setReposted(enabled);
        setMessage(
          enabled
            ? "Reposted with the original builder credited."
            : "Repost undone.",
        );
      }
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
    <article className={styles.reel} aria-label={post.title}>
      <div className={styles.media}>
        {post.src ? (
          <video
            ref={ref}
            src={post.src}
            aria-label={post.title}
            controls
            playsInline
            preload="none"
            onTimeUpdate={(event) => {
              if (!counted.current && event.currentTarget.currentTime >= 3) {
                counted.current = true;
                void changeFeed({ id: post.id, kind: "view" })
                  .then((ok) => {
                    if (!ok) counted.current = false;
                  })
                  .catch(() => {
                    counted.current = false;
                  });
              }
            }}
          />
        ) : (
          <p>Video unavailable. Refresh to try again.</p>
        )}
      </div>
      <div className={styles.story}>
        <div className={styles.creator}>
          <Link href={`/builder-feed?builder=${post.author}`} prefetch={false}>
            @{post.handle}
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
        {post.reshared_by && <p>Reposted by @{post.reshared_by}</p>}
        <h2>{post.title}</h2>
        <p>{post.caption}</p>
        <div className={styles.buttons}>
          <button
            disabled={busy}
            aria-pressed={liked}
            onClick={() => void change("like")}
          >
            {liked ? "♥ Liked" : "♡ Like"}{" "}
            <span>
              {Math.max(0, post.likes + Number(liked) - Number(post.liked))}
            </span>
          </button>
          <span>
            {post.views} {post.views === 1 ? "view" : "views"}
          </span>
          {!mine && (
            <button
              disabled={busy}
              aria-pressed={reposted}
              onClick={() => void change("repost")}
            >
              {reposted ? "Undo repost" : "Repost"}
            </button>
          )}
          <button
            type="button"
            aria-expanded={commentOpen}
            onClick={() => setCommentOpen(!commentOpen)}
          >
            {commentOpen ? "Close comments" : "Comments"}
          </button>
          <Link href={`/real-quests?inspiration=${post.id}`} prefetch={false}>
            Try my own version
          </Link>
        </div>
        {commentOpen && <Comments postId={post.id} />}
        <details className={styles.menu}>
          <summary>More options</summary>
          {mine ? (
            <button
              disabled={busy}
              onClick={() => {
                if (window.confirm("Remove this video from PipuPath?"))
                  void change("remove");
              }}
            >
              Remove my video
            </button>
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
        {message && <p role="status">{message}</p>}
      </div>
    </article>
  );
}
function Comments({ postId }: { postId: string }) {
  const [rows, setRows] = useState<FeedComment[] | null>(null);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    void readComments(postId)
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
  }, [postId]);
  async function change(kind: "add" | "report" | "delete", id: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (!(await changeComment(kind, id, text))) throw Error();
      if (kind === "add") setText("");
      if (kind === "report") setMessage("Reported and hidden for you.");
      setRows(await readComments(postId));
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
        <div key={row.id}>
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

export function Composer() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function upload(data: FormData) {
    const file = data.get("clip");
    const title = data.get("title");
    const caption = data.get("caption");
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > byteLimit ||
      !clipTypes.some((type) => type === file.type) ||
      typeof title !== "string" ||
      typeof caption !== "string"
    ) {
      setMessage("Choose an MP4 or WebM clip no larger than 6 MB.");
      return;
    }
    setBusy(true);
    setMessage("Uploading your clip…");
    const id = crypto.randomUUID();
    let path: string | null = null;
    const storage = createBrowserSupabaseClient().storage.from(clipBucket);
    try {
      path = await reserveClip(id);
      if (!path) {
        setMessage(
          "Upload unavailable. The pilot limit is five attempts a day.",
        );
        return;
      }
      const result = await storage.upload(path, file, {
        upsert: false,
        contentType: file.type,
      });
      if (result.error) throw Error();
      if (!(await publishClip(id, title, caption))) throw Error();
      setMessage("Published to the private pilot.");
      const form = dialog.current?.querySelector("form");
      form?.reset();
      dialog.current?.close();
      router.push("/builder-feed");
      router.refresh();
    } catch {
      if (path) await storage.remove([path]).catch(() => undefined);
      setMessage(
        "Couldn’t post the clip. Your answers are still here; try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className={styles.primary}
        onClick={() => {
          setMessage("");
          dialog.current?.showModal();
        }}
      >
        ＋ Post a build
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void upload(new FormData(e.currentTarget));
          }}
        >
          <h2>Show what you built</h2>
          <p>
            A first try or unfinished project is welcome. Share only footage you
            have permission to share. Leave out contact and location details.
          </p>
          <label>
            Project title <input name="title" maxLength={90} required />
          </label>
          <label>
            What did you try or change?{" "}
            <textarea name="caption" maxLength={350} required />
          </label>
          <label>
            Choose a short clip{" "}
            <input
              name="clip"
              type="file"
              accept={clipTypes.join(",")}
              required
            />
          </label>
          <small>
            MP4 or WebM, up to 6 MB. Visible to other pilot members.
          </small>
          <div className={styles.buttons}>
            <button
              type="button"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button className={styles.primary} disabled={busy} type="submit">
              Post to feed
            </button>
          </div>
          <p role="status">{message}</p>
        </form>
      </dialog>
    </>
  );
}
