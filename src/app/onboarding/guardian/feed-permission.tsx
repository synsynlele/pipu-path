import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requestSharedGuardianAccess } from "@/modules/builder-feed/shared-guardian-actions";

export function FeedPermission({
  status,
  failed,
}: {
  status: string;
  failed: boolean;
}) {
  const canRequest = ["ready", "expired", "declined", "withdrawn"].includes(
    status,
  );
  return (
    <div className="space-y-5">
      {failed && <p role="alert">We couldn’t save this choice. Try again.</p>}
      {status === "expired" && (
        <p role="status">
          This permission expired. Submit a new request to continue sharing.
        </p>
      )}
      {status === "withdrawn" && <p role="status">Permission was withdrawn.</p>}
      {status === "declined" && (
        <p role="status">The request wasn’t approved.</p>
      )}
      {status === "pending" && (
        <p role="status">
          Your request is awaiting guardian verification. You can continue to
          the Feed while we review it.
        </p>
      )}
      {status === "approved" && (
        <p role="status">Shared Feed access is active.</p>
      )}
      {status === "unavailable" && (
        <p role="status">Sharing setup is currently unavailable.</p>
      )}
      {canRequest && (
        <form action={requestSharedGuardianAccess} className="space-y-4">
          <p>
            A parent or legal guardian can give permission to post videos, add a
            profile name and photo, follow builders, like posts and comment.
            Signed-in Feed members can see shared profiles and activity.
          </p>
          <label className="block">
            Parent or legal guardian’s full name
            <input
              name="guardian-name"
              required
              minLength={2}
              maxLength={120}
              autoComplete="off"
              className="border-border mt-1 block min-h-12 w-full rounded-xl border px-3"
            />
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="notice" required />
            <span>
              I am this builder’s parent or legal guardian. I approve the
              signed-in Feed features above after PipuPath verifies my
              authority.
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="public-posts" />
            <span>
              I also allow this builder to choose to make individual videos
              public. Anyone can view or copy those videos without signing in.
            </span>
          </label>
          <p className="text-muted text-sm">
            The reviewer uses your name to verify the request. You can withdraw
            permission from Profile at any time.
          </p>
          <Button type="submit">Send for verification</Button>
        </form>
      )}
      {(status === "pending" || status === "approved") && (
        <form action={requestSharedGuardianAccess}>
          <Button
            name="choice"
            value="withdraw"
            type="submit"
            variant="secondary"
          >
            Withdraw Feed permission
          </Button>
        </form>
      )}
      <Link
        href="/real-quests"
        className="inline-flex min-h-11 items-center underline"
      >
        Continue to Quests
      </Link>
    </div>
  );
}
