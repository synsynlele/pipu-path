import { notFound } from "next/navigation";
import Link from "next/link";
import { SignOutForm } from "@/components/navigation/sign-out-form";
import { BrandMark } from "@/components/brand/brand-mark";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { feedEnabled } from "@/modules/builder-feed/contract";
import {
  loadCommentReportQueue,
  loadReportQueue,
} from "@/modules/builder-feed/dal";
import { loadStudentProjectReports } from "@/modules/builder-feed/student-gallery";
import { reviewStudentProject } from "@/modules/builder-feed/student-gallery-actions";
import { Button } from "@/components/ui/button";
import { ModerationList } from "./screen";
import styles from "../screen.module.css";
import { FeedTheme } from "../theme";

export const metadata = {
  title: "Builder Feed moderation",
  robots: { index: false, follow: false },
};
export default async function ModerationPage({
  searchParams,
}: { searchParams?: Promise<{ student?: string }> } = {}) {
  if (!feedEnabled()) notFound();
  const [reports, comments, projects, params, identity] = await Promise.all([
    loadReportQueue(),
    loadCommentReportQueue(),
    loadStudentProjectReports(),
    searchParams,
    getIdentityState(),
  ]);
  if (!reports || !identity.user) notFound();
  return (
    <main className={styles.shell}>
      <header className={`${styles.bar} ${styles.brandBar}`}>
        <BrandMark href="/builder-feed" inverse className={styles.feedBrand} />
        <Link href="/builder-feed">Back to Discover</Link>
        <SignOutForm mobile />
      </header>
      <FeedTheme />
      <section className={styles.profilePage}>
        <ModerationList
          reports={reports}
          comments={comments}
          reviewer={identity.user.id}
        />
        {params?.student ? (
          <p role="status" className="mt-3">
            {params.student === "reviewed"
              ? "Project report reviewed."
              : "Could not review that project report."}
          </p>
        ) : null}
        {projects?.length ? (
          <section
            className="mt-5 space-y-3"
            aria-label="Student project reports"
          >
            <h2 className="text-xl font-semibold">Student project reports</h2>
            <p>
              Pending reports hide the clip for the reporter. Choose Hide clip
              if your review finds a reason to remove it from the shared Feed.
              For “Not a build,” check what the builder made, tested, or
              improved.
            </p>
            {projects.map((item) => (
              <article
                key={item.id}
                className="space-y-2 rounded-xl border p-3"
              >
                <p>
                  {item.reason === "private_info"
                    ? "Personal information"
                    : item.reason === "unsafe"
                      ? "Unsafe content"
                      : "Not a build or other project concern"}
                </p>
                <video
                  aria-label="Reported project clip"
                  className="w-full max-w-md rounded-lg"
                  src={`/api/builder-feed/student-clip?draft=${item.draft}&review=1`}
                  preload="none"
                  controls
                  playsInline
                  muted
                />
                <form
                  action={reviewStudentProject}
                  className="flex flex-wrap gap-2"
                >
                  <input type="hidden" name="report" value={item.id} />
                  <Button type="submit" name="decision" value="hide">
                    Hide clip
                  </Button>
                  <Button
                    type="submit"
                    name="decision"
                    value="dismiss"
                    variant="secondary"
                  >
                    Dismiss report
                  </Button>
                </form>
              </article>
            ))}
          </section>
        ) : null}
      </section>
    </main>
  );
}
