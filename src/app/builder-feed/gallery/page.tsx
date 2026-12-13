import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { findStudentGallery } from "@/modules/builder-feed/student-gallery";
import { reportStudentProject } from "@/modules/builder-feed/student-gallery-actions";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";

export const metadata: Metadata = {
  title: "Student Work · PipuPath",
  robots: { index: false, follow: false },
};

export default async function StudentGalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string; result?: string }>;
}) {
  if (!feedEnabled()) notFound();
  const identity = await getIdentityState();
  if (!identity.user) redirect("/login?next=/builder-feed/gallery");
  const query = await searchParams;
  const offset = /^\d{1,3}$/.test(query.offset ?? "")
    ? Math.min(960, Number(query.offset))
    : 0;
  const gallery = await findStudentGallery(offset);
  if (!gallery) redirect("/builder-feed");
  return (
    <main id="main-content" className="mx-auto w-full max-w-xl px-4 py-8">
      <div className="flex flex-wrap justify-between gap-3">
        <Link
          className="text-primary font-semibold underline"
          href="/builder-feed"
        >
          Back to Builder Feed
        </Link>
        {identity.profile?.is_minor ? (
          <Link
            className="text-primary font-semibold underline"
            href="/builder-feed/projects"
          >
            Post a project
          </Link>
        ) : null}
      </div>
      <Surface className="mt-4 p-5 sm:p-7">
        <h1 className="text-navy text-2xl font-bold">Student Work</h1>
        <p className="text-muted mt-2 text-sm">
          See projects that builders chose to share with eligible students and
          approved educators. This gallery is not public.
        </p>
        {query.result === "reported" ? (
          <p role="status" className="mt-2 text-sm">
            Report sent. The clip is hidden while it’s reviewed.
          </p>
        ) : query.result === "failed" ? (
          <p role="status" className="mt-2 text-sm">
            Could not report this clip. It may no longer be visible.
          </p>
        ) : null}
        {gallery.ids.length ? (
          <ol className="mt-5 space-y-3" aria-label="Student projects">
            {gallery.ids.map((id, index) => (
              <li key={id} className="rounded-xl border p-3">
                <h2 className="font-semibold">Student build</h2>
                <video
                  className="mt-2 w-full rounded-lg"
                  aria-label={`Student build ${offset + index + 1}`}
                  src={`/api/builder-feed/student-clip?draft=${id}`}
                  preload="none"
                  muted
                  playsInline
                  controls
                />
                <details className="mt-2">
                  <summary>Report this clip</summary>
                  <form
                    action={reportStudentProject}
                    className="space-y-2 pt-2"
                  >
                    <input type="hidden" name="draft" value={id} />
                    <label className="block text-sm">
                      Reason
                      <select
                        className="ml-2 rounded border p-1"
                        name="reason"
                        required
                        defaultValue=""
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
                    <Button variant="secondary" type="submit">
                      Send report
                    </Button>
                  </form>
                </details>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-5 text-sm">No student clips here yet.</p>
        )}
        {offset > 0 || gallery.more ? (
          <nav
            aria-label="Gallery pages"
            className="mt-4 flex flex-wrap gap-4 text-sm"
          >
            {offset > 0 ? (
              <Link
                href={`/builder-feed/gallery?offset=${Math.max(0, offset - 8)}`}
              >
                Previous projects
              </Link>
            ) : null}
            {gallery.more && offset < 960 ? (
              <Link href={`/builder-feed/gallery?offset=${offset + 8}`}>
                Next projects
              </Link>
            ) : null}
          </nav>
        ) : null}
      </Surface>
    </main>
  );
}
