import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { getAdultBuildCheck } from "@/modules/builder-feed/adult-build-check";
import { submitAdultBuildCheck } from "@/modules/builder-feed/adult-build-check-actions";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { loadBuilderFeed } from "@/modules/builder-feed/dal";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Show a real build · PipuPath",
  robots: { index: false, follow: false },
};

const path = "/builder-feed/build-check";

export default async function AdultBuildCheckPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string; offset?: string }>;
}) {
  if (!feedEnabled()) notFound();
  const { user } = await getIdentityState();
  if (!user) redirect("/login?next=" + path);
  const params = await searchParams;
  const offset = /^\d{1,3}$/.test(params.offset ?? "")
    ? Math.min(960, Number(params.offset))
    : 0;
  const state = await getAdultBuildCheck(user.id);
  if (!state) notFound();
  const locked = state === "pending" || state === "approved";
  const feed = locked ? null : await loadBuilderFeed(false, offset, user.id);
  const posts = feed?.posts.filter((post) => post.author === user.id) ?? [];
  return (
    <main id="main-content" className="mx-auto w-full max-w-xl px-4 py-8">
      <Link
        href="/builder-feed/profile"
        className="text-primary font-semibold underline"
      >
        Back to Profile
      </Link>
      <Surface className="mt-4 space-y-4 p-5 sm:p-7">
        <h1 className="text-navy text-2xl font-bold">Show a real build</h1>
        <p>
          Pick one of your own Builder Feed videos. Show the problem, what you
          tried, and what happened. An unfinished project counts.
        </p>
        <p className="text-sm">
          KAEC can mark your profile as <strong>Build verified</strong>. This
          recognises your work. It does not verify your identity or give access
          to student posts.
        </p>
        {params.result && (
          <p role="status">
            {params.result === "saved"
              ? "Saved."
              : "No change was made. Check that this is still one of your published videos."}
          </p>
        )}
        {state === "pending" && (
          <p>
            Your build is waiting for review. You can keep posting as usual.
          </p>
        )}
        {state === "approved" && (
          <p>
            Your profile shows <strong>Build verified</strong> while your
            reviewed clip is available.
          </p>
        )}
        {state === "declined" && (
          <p>That build was not verified. You can submit another one.</p>
        )}
        {locked ? (
          <form action={submitAdultBuildCheck}>
            <Button
              type="submit"
              name="choice"
              value="withdraw"
              variant="secondary"
            >
              Withdraw verification
            </Button>
          </form>
        ) : posts.length ? (
          <form action={submitAdultBuildCheck} className="space-y-3">
            <label className="block">
              Your video
              <select
                name="post"
                required
                className="mt-1 block w-full rounded-md border bg-transparent p-2"
              >
                <option value="">Choose one of your videos</option>
                {posts.map((post) => (
                  <option key={post.id} value={post.id}>
                    {post.title}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" name="choice" value="submit">
              Send for review
            </Button>
          </form>
        ) : (
          <p>
            Post your first build with the tools button on the{" "}
            <Link className="text-primary underline" href="/builder-feed">
              Builder Feed
            </Link>
            , then come back here.
          </p>
        )}
        {!locked && (offset > 0 || feed?.more) && (
          <nav aria-label="Your videos" className="flex flex-wrap gap-4">
            {offset > 0 && (
              <Link
                className="text-primary underline"
                href={path + "?offset=" + Math.max(0, offset - 8)}
              >
                Newer videos
              </Link>
            )}
            {feed?.more && (
              <Link
                className="text-primary underline"
                href={path + "?offset=" + (offset + 8)}
              >
                Older videos
              </Link>
            )}
          </nav>
        )}
      </Surface>
    </main>
  );
}
