import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { getAdultBuildReviewQueue } from "@/modules/builder-feed/adult-build-check";
import { decideAdultBuildCheck } from "@/modules/builder-feed/adult-build-check-actions";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Review real builds · PipuPath",
  robots: { index: false, follow: false },
};
const path = "/builder-feed/build-check/review";

export default async function ReviewAdultBuilds({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; result?: string; offset?: string }>;
}) {
  if (!feedEnabled()) notFound();
  if (!(await getIdentityState()).user) redirect("/login?next=" + path);
  const params = await searchParams;
  const approved = params.state === "approved";
  const offset = /^\d{1,3}$/.test(params.offset ?? "")
    ? Math.min(980, Number(params.offset))
    : 0;
  const queue = await getAdultBuildReviewQueue(approved, offset);
  if (!queue) notFound();
  const page = (index: number) =>
    path + "?state=" + (approved ? "approved" : "pending") + "&offset=" + index;
  return (
    <main id="main-content" className="mx-auto w-full max-w-xl px-4 py-8">
      <Link
        href="/builder-feed/guardian-review"
        className="text-primary font-semibold underline"
      >
        Back to access review
      </Link>
      <Surface className="mt-4 space-y-4 p-5 sm:p-7">
        <h1 className="text-navy text-2xl font-bold">Review real builds</h1>
        <p>
          Watch the builder’s video. Look for a real problem, an attempt, and
          what happened or what they learned. An unfinished build counts. This
          does not grant access to student videos.
        </p>
        <nav aria-label="Build review status" className="flex gap-4">
          <Link className="text-primary underline" href={path}>
            Pending
          </Link>
          <Link
            className="text-primary underline"
            href={path + "?state=approved"}
          >
            Verified
          </Link>
        </nav>
        {params.result && (
          <p role="status">
            {params.result === "saved"
              ? "Decision recorded."
              : "No decision was recorded."}
          </p>
        )}
        {!queue.rows.length && <p>No matching builds.</p>}
        {queue.rows.map((item) => (
          <section key={item.post} className="space-y-3 rounded-lg border p-3">
            <h2 className="font-semibold">{item.title}</h2>
            <p>@{item.handle}</p>
            <Link
              className="text-primary underline"
              href={`/builder-feed?post=${item.post}&author=${item.builder}`}
            >
              Watch this build
            </Link>
            <form action={decideAdultBuildCheck} className="space-y-3">
              <input type="hidden" name="builder" value={item.builder} />
              <input type="hidden" name="post" value={item.post} />
              {approved ? (
                <Button
                  type="submit"
                  name="choice"
                  value="revoke"
                  variant="secondary"
                >
                  Remove verification
                </Button>
              ) : (
                <>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" name="checked" />
                    <span>
                      I watched the clip and it shows a real attempt to build or
                      solve something.
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" name="choice" value="approve">
                      Verify build
                    </Button>
                    <Button
                      type="submit"
                      name="choice"
                      value="decline"
                      variant="secondary"
                    >
                      Decline
                    </Button>
                  </div>
                </>
              )}
            </form>
          </section>
        ))}
        <nav aria-label="Review pages" className="flex gap-4">
          {offset > 0 && (
            <Link
              className="text-primary underline"
              href={page(Math.max(0, offset - 20))}
            >
              Previous
            </Link>
          )}
          {queue.more && offset < 980 && (
            <Link className="text-primary underline" href={page(offset + 20)}>
              Next
            </Link>
          )}
        </nav>
      </Surface>
    </main>
  );
}
