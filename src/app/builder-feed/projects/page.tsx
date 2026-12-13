import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import {
  feedEnabled,
  isStudentSharingAge,
} from "@/modules/builder-feed/contract";
import { loadStudentDrafts } from "@/modules/builder-feed/student-drafts";
import {
  removeStudentDraft,
  removeStudentClip,
  saveStudentDraft,
} from "@/modules/builder-feed/student-draft-actions";
import { shareStudentProject } from "@/modules/builder-feed/student-gallery-actions";
import { Composer } from "../composer";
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
    clip_removed: "Project clip removed.",
    clip_saved: "Private clip saved.",
    share_saved_private:
      "The clip was saved privately, but could not be shared.",
    gallery_failed: "Could not change who can see this clip.",
    shared: "Project shared to Builder Feed.",
    private: "This clip is private now.",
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
          Write down what you built and what changed. Clips stay private unless
          you share them to Builder Feed with approved, signed-in PipuPath
          participants. They never appear on the public feed.
        </p>
        {result && notices[result] ? (
          <p role="status" className="mt-3 text-sm">
            {notices[result]}
          </p>
        ) : null}
        {state?.gallery_allowed ? (
          <Link
            className="text-primary mt-3 inline-block font-semibold underline"
            href="/builder-feed"
          >
            Open Builder Feed
          </Link>
        ) : null}
        {state?.allowed &&
        !state.gallery_allowed &&
        isStudentSharingAge(identity.profile?.age_band) ? (
          <Link
            className="text-primary mt-3 inline-block font-semibold underline"
            href="/builder-feed/student-access"
          >
            Set up project sharing with your guardian
          </Link>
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
                    {item.clip_held ? (
                      <p className="mt-3 text-sm">
                        This clip is hidden. You can remove it.
                      </p>
                    ) : null}
                    {item.has_clip ||
                    item.clip_removal_pending ||
                    item.clip_held ? (
                      <form action={removeStudentClip} className="mt-2">
                        <input type="hidden" name="draft" value={item.id} />
                        <Button type="submit" variant="secondary">
                          Remove private clip
                        </Button>
                      </form>
                    ) : state.clips_allowed ? (
                      <Composer
                        studentProject={{
                          draft: item.id,
                          canShare: state.gallery_allowed === true,
                        }}
                      />
                    ) : null}
                    {item.has_clip &&
                    (state.gallery_allowed || item.gallery_shared) ? (
                      <form
                        action={shareStudentProject}
                        className="mt-3 space-y-2"
                      >
                        <input type="hidden" name="draft" value={item.id} />
                        {item.gallery_shared ? (
                          <p className="text-sm">Shared to Builder Feed.</p>
                        ) : (
                          <label className="flex items-start gap-2 text-sm">
                            <input
                              type="checkbox"
                              name="confirm"
                              required
                              className="mt-1"
                            />
                            This clip shows what I built, tested, or improved.
                            It doesn’t show faces, names, contact details, or
                            school identifiers. Approved PipuPath participants
                            who know my exact @username can find it.
                          </label>
                        )}
                        <Button
                          type="submit"
                          variant="secondary"
                          name="choice"
                          value={item.gallery_shared ? "private" : "share"}
                        >
                          {item.gallery_shared
                            ? "Make private"
                            : "Share to Builder Feed"}
                        </Button>
                      </form>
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
