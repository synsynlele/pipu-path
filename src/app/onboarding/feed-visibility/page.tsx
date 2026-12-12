import { redirect } from "next/navigation";
import { AuthShell } from "@/components/shells/auth-shell";
import { publicWelcomeEnabled } from "@/modules/builder-feed/welcome";
import { saveFeedVisibilityNotice } from "@/modules/identity/application/auth-actions";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";

export default async function FeedVisibilityPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { user, checkpoint } = await getIdentityState();
  if (!user) redirect("/login?next=/onboarding/identity");
  if (checkpoint?.status === "completed") redirect("/builder-feed");
  if (
    !publicWelcomeEnabled() ||
    user.user_metadata?.builder_feed_visibility_notice === "welcome-public-v1"
  )
    redirect("/onboarding/identity");

  return (
    <AuthShell
      title="Who can see your videos?"
      description="You choose who can watch each video before you post it."
    >
      <dl className="mb-6 space-y-3 text-sm leading-6">
        <div>
          <dt className="font-semibold">Signed-in only</dt>
          <dd>Only PipuPath users with Feed access can watch.</dd>
        </div>
        <div>
          <dt className="font-semibold">Make public</dt>
          <dd>Anyone can watch or copy it, even without a PipuPath account.</dd>
        </div>
      </dl>
      <form action={saveFeedVisibilityNotice} className="space-y-4">
        <label className="flex items-start gap-2 text-sm">
          <input
            required
            type="checkbox"
            name="understood"
            className="mt-1 size-5"
          />
          I understand that public videos appear on the signed-out Feed.
        </label>
        {(await searchParams).error && (
          <p role="alert">We couldn’t save this. Please try again.</p>
        )}
        <button
          type="submit"
          className="pp-button-primary min-h-11 rounded-xl px-5 py-2 font-semibold"
        >
          Continue to account setup
        </button>
      </form>
    </AuthShell>
  );
}
