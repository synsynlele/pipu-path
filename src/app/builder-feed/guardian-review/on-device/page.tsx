import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getCurrentPlatformAdminRole } from "@/modules/admin/infrastructure/admin-dal";
import { Button } from "@/components/ui/button";
import { feedEnabled } from "@/modules/builder-feed/contract";
import { feedClient } from "@/modules/builder-feed/dal";
import { reviewOnDeviceGuardian } from "@/modules/builder-feed/on-device-guardian-actions";

import { reviewSharedGuardianAccess } from "@/modules/builder-feed/shared-guardian-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Guardian acknowledgement review",
  robots: { index: false, follow: false },
};

export default async function OnDeviceGuardianReview({
  searchParams,
}: {
  searchParams: Promise<{
    state?: string;
    offset?: string;
    result?: string;
    scope?: string;
  }>;
}) {
  if (!feedEnabled()) notFound();
  const params = await searchParams;
  const approved = params.state === "approved";
  const shared = params.scope === "shared";
  const offset = /^\d{1,3}$/.test(params.offset ?? "")
    ? Math.min(980, Number(params.offset))
    : 0;
  const { client, rpc } = await feedClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) {
    if (process.env.E2E_BUILDER_ISOLATED_CONFIRMED === "yes")
      console.info("[guardian-review-proof] missing browser session");
    notFound();
  }
  const result = await rpc(
    shared
      ? "builder_feed_shared_guardian_queue"
      : "builder_feed_on_device_guardian_queue",
    {
      p_offset: offset,
      p_approved: approved,
    },
  );
  const rows = z
    .array(
      z.object({
        request_id: z.uuid(),
        pending_name: z.string().nullable(),
        student_handle: z.string(),
        public_posts: z.boolean().optional(),
      }),
    )
    .safeParse(result.data);
  if (result.error || !rows.success) {
    if (process.env.E2E_BUILDER_ISOLATED_CONFIRMED === "yes") {
      const error = z.object({ code: z.string() }).safeParse(result.error);
      console.info("[guardian-review-proof]", {
        rpc: error.success ? error.data.code : "no RPC error",
        shape: result.data === null ? "null" : typeof result.data,
        fields: rows.success
          ? []
          : rows.error.issues.map((issue) => issue.path),
      });
    }
    notFound();
  }
  const adminRole = await getCurrentPlatformAdminRole();
  const path = "/builder-feed/guardian-review/on-device";
  const query = shared ? "?scope=shared" : "";
  const separator = shared ? "&" : "?";
  return (
    <main id="main-content" className="mx-auto max-w-xl space-y-4 px-5 py-8">
      <Link href={adminRole ? "/admin" : "/builder-feed/profile"}>
        {adminRole ? "Back to Mission Control" : "Back to Profile"}
      </Link>
      <h1 className="text-2xl font-bold">
        {shared ? "Shared Feed consent" : "Guardian acknowledgement requests"}
      </h1>
      <p>
        Confirm the guardian’s identity and authority for this student using
        KAEC’s approved private process. A name by itself is not proof. Do not
        upload evidence here.
      </p>
      <nav className="flex flex-wrap gap-4">
        <Link href={path + query}>Pending</Link>
        <Link href={path + query + separator + "state=approved"}>Approved</Link>
        {shared ? (
          adminRole === "owner" || adminRole === "operator" ? (
            <Link href="/admin/users">Platform users</Link>
          ) : null
        ) : (
          <Link href={path + "?scope=shared"}>Shared Feed requests</Link>
        )}
      </nav>
      {params.result && (
        <p role="status">
          {params.result === "saved"
            ? "Decision recorded."
            : "No decision was recorded."}
        </p>
      )}
      {rows.data.length === 0 && <p>No matching requests.</p>}
      {rows.data.map((row) => (
        <section
          key={row.request_id}
          className="space-y-3 rounded-lg border p-3"
        >
          <h2 className="font-semibold">@{row.student_handle}</h2>
          {row.pending_name && <p>Guardian: {row.pending_name}</p>}
          {shared && (
            <p>
              {row.public_posts
                ? "Signed-in features and optional public videos"
                : "Signed-in features only"}
            </p>
          )}
          <form
            action={
              shared ? reviewSharedGuardianAccess : reviewOnDeviceGuardian
            }
            className="space-y-3"
          >
            <input type="hidden" name="request" value={row.request_id} />
            {approved ? (
              <Button name="choice" value="revoke" type="submit">
                Revoke approval
              </Button>
            ) : (
              <>
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="verified" />
                  <span>
                    I independently confirmed this adult’s identity, their
                    authority to approve, and the consent choices shown for this
                    request.
                  </span>
                </label>
                <div className="flex gap-3">
                  <Button name="choice" value="approve" type="submit">
                    Approve
                  </Button>
                  <Button
                    name="choice"
                    value="decline"
                    type="submit"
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
      {offset > 0 && (
        <Link
          className="mr-4"
          href={
            path +
            "?state=" +
            (approved ? "approved" : "pending") +
            "&offset=" +
            Math.max(0, offset - 20)
          }
        >
          Previous
        </Link>
      )}
      {rows.data.length === 20 && offset < 980 && (
        <Link
          href={
            path +
            "?state=" +
            (approved ? "approved" : "pending") +
            "&offset=" +
            (offset + 20)
          }
        >
          Next
        </Link>
      )}
    </main>
  );
}
