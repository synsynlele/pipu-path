import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { loadStudentDrafts } from "@/modules/builder-feed/student-drafts";
import {
  removeStudentDraft,
  removeStudentClip,
  saveStudentDraft,
} from "@/modules/builder-feed/student-draft-actions";
import { ProjectClip } from "./project-clip";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";

export const metadata: Metadata = {
  title: "My project drafts · PipuPath",
  robots: { index: false, follow: false },
};

export default async function StudentProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  if (!feedEnabled()) notFound();
  const identity = await getIdentityState();
  if (!identity.user) redirect("/login?next=/builder-feed/projects");
  const [state, { result }] = await Promise.all([
    loadStudentDrafts(),
    searchParams,
  ]);
  if (!state?.allowed && !state?.has_saved && result !== "deleted")
    redirect("/builder-feed");

  const notices: Record<string, string> = {
    saved: "Draft saved. Only you can see it.",
    deleted: "Draft deleted.",
    clip_removed: "Private clip removed.",
    failed: "Could not complete that action. Check your access and try again.",
  };
  const field = "border-border mt-2 w-full rounded-xl border px-3 py-2";
  return (
    <main id="main-content" className="mx-auto w-full max-w-xl px-4 py-8">
      <Link
        className="text-primary font-semibold underline"
        href="/builder-feed"
      >
        Back to Builder Feed
      </Link>
      <Surface className="mt-4 p-5 sm:p-7">
        <h1 className="text-navy text-2xl font-bold">My project drafts</h1>
        <p className="text-muted mt-2 text-sm">
          Write down what you built and what changed. Saved drafts and clips
          are only visible to you. Sharing isn’t available here.
        </p>
        {result && notices[result] ? (
          <p role="status" className="mt-3 text-sm">
            {notices[result]}
          </p>
        ) : null}
        {state?.allowed ? (
          <>
            <form action={saveStudentDraft} className="mt-5 space-y-3">
              <label className="block">
                What did you build?
                <input className={field} name="title" required maxLength={80} />
              </label>
              <label className="block">
                What did you try?
                <textarea
                  className={field}
                  name="tried"
                  required
                  maxLength={240}
                  rows={2}
                />
              </label>
              <label className="block">
                What changed?
                <textarea
                  className={field}
                  name="changed"
                  required
                  maxLength={240}
                  rows={2}
                />
              </label>
              <Button type="submit">Save private draft</Button>
            </form>
            {state.drafts.length ? (
              <ul aria-label="Saved drafts" className="mt-8 space-y-3">
                {state.drafts.map((item) => (
                  <li
                    key={item.id}
                    className="border-border rounded-xl border p-3"
                  >
                    <h2 className="font-semibold">{item.title}</h2>
                    <p className="mt-2 text-sm">
                      <strong>Tried:</strong> {item.tried}
                    </p>
                    <p className="text-sm">
                      <strong>Changed:</strong> {item.changed}
                    </p>
                    {item.has_clip ? (
                      <video
                        aria-label="Your private project clip"
                        className="mt-3 w-full rounded-lg"
                        src={`/api/builder-feed/student-clip?draft=${item.id}`}
                        preload="none"
                        controls
                        playsInline
                        muted
                      />
                    ) : null}
                    {item.has_clip || item.clip_removal_pending ? (
                      <form action={removeStudentClip} className="mt-2">
                        <input type="hidden" name="draft" value={item.id} />
                        <Button type="submit" variant="secondary">
                          Remove private clip
                        </Button>
                      </form>
                    ) : state.clips_allowed ? (
                      <ProjectClip draft={item.id} />
                    ) : null}
                    <form action={removeStudentDraft} className="mt-2">
                      <input type="hidden" name="draft" value={item.id} />
                      <Button
                        type="submit"
                        variant="secondary"
                        aria-label={`Delete draft: ${item.title}`}
                      >
                        Delete draft
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : state?.has_saved ? (
          <details className="mt-4">
            <summary>Delete my saved drafts</summary>
            <p className="my-2 text-sm">
              Project drafts are turned off for your account. You can still
              delete all your saved drafts.
            </p>
            <form action={removeStudentDraft}>
              <input type="hidden" name="draft" value="all" />
              <Button type="submit" variant="secondary">
                Permanently delete all drafts
              </Button>
            </form>
          </details>
        ) : null}
      </Surface>
    </main>
  );
}
