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
import { loadStudentPeerState } from "@/modules/builder-feed/student-peer";
import {
  reportStudentProject,
  shareStudentProject,
  updateStudentPeerGrant,
} from "@/modules/builder-feed/student-peer-actions";
import { PeerCode } from "./peer-code";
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
  const [state, peers, { result }] = await Promise.all([
    loadStudentDrafts(),
    loadStudentPeerState(),
    searchParams,
  ]);
  if (!state?.allowed && !state?.has_saved && result !== "deleted")
    redirect("/builder-feed");

  const notices: Record<string, string> = {
    saved: "Draft saved. Only you can see it.",
    deleted: "Draft deleted.",
    clip_removed: "Project clip removed.",
    peer_failed: "Could not update that share. Check the code or try again.",
    shared: "Invite sent. Only the account that made the code can accept it.",
    peer_accepted: "Project added to your shared clips.",
    peer_revoked: "Sharing removed.",
    peer_reported: "Report sent. That clip is hidden while it’s reviewed.",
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
          Write down what you built and what changed. Saved clips are private
          unless you invite a specific builder and they accept. Nothing here
          appears on the public feed.
        </p>
        {result && notices[result] ? (
          <p role="status" className="mt-3 text-sm">
            {notices[result]}
          </p>
        ) : null}
        {peers?.allowed ? (
          <section
            className="mt-5 mb-5 space-y-4 border-b pb-5"
            aria-label="Shared clips"
          >
            <h2 className="text-navy text-xl font-semibold">Shared clips</h2>
            <PeerCode />
            {peers.pending.map((id) => (
              <form
                key={id}
                action={updateStudentPeerGrant}
                className="rounded-xl border p-3"
              >
                <p className="mb-2 text-sm">
                  A builder used your code to invite you to watch a project.
                </p>
                <input type="hidden" name="grant" value={id} />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" name="choice" value="accept">
                    Accept clip
                  </Button>
                  <Button
                    type="submit"
                    variant="secondary"
                    name="choice"
                    value="revoke"
                  >
                    Decline
                  </Button>
                </div>
              </form>
            ))}
            {peers.received.map((item) => (
              <article
                key={item.id}
                className="space-y-3 rounded-xl border p-3"
              >
                <h3 className="font-semibold">A project shared with you</h3>
                <video
                  aria-label="Project shared with you"
                  className="w-full rounded-lg"
                  src={`/api/builder-feed/student-clip?draft=${item.draft}`}
                  preload="none"
                  controls
                  playsInline
                  muted
                />
                <form action={updateStudentPeerGrant}>
                  <input type="hidden" name="grant" value={item.id} />
                  <Button
                    type="submit"
                    name="choice"
                    value="revoke"
                    variant="secondary"
                  >
                    Remove shared clip
                  </Button>
                </form>
                <details>
                  <summary>Report this clip</summary>
                  <form
                    action={reportStudentProject}
                    className="mt-2 space-y-2"
                  >
                    <input type="hidden" name="draft" value={item.draft} />
                    <label className="block text-sm">
                      Reason
                      <select
                        name="reason"
                        required
                        defaultValue=""
                        className={field}
                      >
                        <option value="" disabled>
                          Choose a reason
                        </option>
                        <option value="private_info">
                          Personal information
                        </option>
                        <option value="unsafe">Unsafe content</option>
                        <option value="other">Something else</option>
                      </select>
                    </label>
                    <Button type="submit" variant="secondary">
                      Send report
                    </Button>
                  </form>
                </details>
              </article>
            ))}
          </section>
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
                      <ProjectClip draft={item.id} />
                    ) : null}
                    {item.has_clip && peers?.allowed ? (
                      <form
                        action={shareStudentProject}
                        className="mt-3 space-y-2"
                      >
                        <input type="hidden" name="draft" value={item.id} />
                        <label className="block text-sm">
                          Recipient’s one-use code
                          <input
                            name="code"
                            className={field}
                            required
                            maxLength={36}
                            autoComplete="off"
                            autoCapitalize="none"
                          />
                        </label>
                        <Button type="submit" variant="secondary">
                          Invite one builder
                        </Button>
                      </form>
                    ) : null}
                    {peers?.outgoing
                      .filter((grant) => grant.draft === item.id)
                      .map((grant) => (
                        <form
                          key={grant.id}
                          action={updateStudentPeerGrant}
                          className="mt-2 flex flex-wrap items-center gap-2"
                        >
                          <input type="hidden" name="grant" value={grant.id} />
                          <span className="text-sm">
                            {grant.accepted ? "Viewer" : "Pending invite"}{" "}
                            {grant.id.slice(0, 6).toUpperCase()}
                          </span>
                          <Button
                            type="submit"
                            variant="secondary"
                            name="choice"
                            value="revoke"
                          >
                            Revoke
                          </Button>
                        </form>
                      ))}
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
