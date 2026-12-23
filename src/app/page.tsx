import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand/brand-mark";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { user } = await getIdentityState();
  if (user) redirect("/real-quests");
  return (
    <main
      id="main-content"
      className="min-h-svh bg-[#241e5b] px-4 py-6 text-white sm:px-8"
    >
      <div className="mx-auto max-w-2xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <BrandMark inverse href={null} />
          <Link
            href="/login?next=/real-quests"
            className="min-h-11 rounded-xl border border-white/40 px-4 py-3 font-semibold text-white"
          >
            Sign in
          </Link>
        </header>
        <section className="mt-10 rounded-3xl bg-[#ffffff] p-6 text-[#242241] sm:p-10">
          <p className="font-bold text-[#5b3dd4]">
            REAL QUESTS · YOUR NEXT MOVE
          </p>
          <h1 className="mt-3 text-4xl leading-tight font-extrabold">
            Discover what you carry. Build something useful.
          </h1>
          <p className="mt-4 text-base leading-7">
            Choose a real problem, try a solution, learn from what happens and
            make it better. Your potential grows through action.
          </p>
          <Link
            href="/signup"
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#5b3dd4] px-5 py-3 font-bold text-white"
          >
            Start my first Quest
          </Link>
          <p className="mt-3 text-sm">
            Already building?{" "}
            <Link
              className="font-semibold underline"
              href="/login?next=/real-quests"
            >
              Continue my Quest
            </Link>
            .
          </p>
        </section>
        <section
          className="mt-6 rounded-3xl bg-[#f5f1ff] p-6 text-[#242241]"
          aria-label="What you can do"
        >
          <h2 className="text-lg font-bold">Start with your own problem</h2>
          <p className="mt-2 text-sm leading-6">
            Think of something at home, in your school or in your community that
            could work better.
          </p>
          <ol className="mt-4 space-y-3 text-sm">
            <li>1. Discover a problem that matters to you.</li>
            <li>2. Build and test a small solution.</li>
            <li>3. Record what you learned and improve it.</li>
          </ol>
        </section>
        <nav
          aria-label="Optional activities"
          className="mt-6 flex flex-wrap gap-5 text-sm font-semibold"
        >
          {feedEnabled() && (
            <Link href="/builder-feed" className="underline">
              See what builders are creating
            </Link>
          )}
          <Link href="/play" className="underline">
            Explore the City
          </Link>
        </nav>
      </div>
    </main>
  );
}
